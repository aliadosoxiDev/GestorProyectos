import type { CifraEstimadaFase, Presupuesto } from "@/db/schema";
import type { CitaRespaldo } from "@/db/schema/modelos-mga";
import { edicionCifraSchema } from "@/features/presupuesto/domain/edicion";
import { cifrasDe } from "@/features/presupuesto/domain/vacios";

/** Lo que pide Hugo para una cifra del presupuesto: la clave, el valor y su fuente. */
export type CorreccionPedida = {
  clave: string;
  valor: number;
  cita?: { documento: string; fragmento?: string; pasaje?: number };
  dichoPorEquipo?: boolean;
  motivo: string;
};

/** Verifica la cita contra lo que Hugo leyó: que esté y que traiga alguno de los números. */
export type VerificarCita = (cita: NonNullable<CorreccionPedida["cita"]>, numeros: number[]) => { cita: CitaRespaldo } | { error: string };

/**
 * Las correcciones de cifras del presupuesto que se pueden anotar, y por qué
 * se rechazan las demás (C4 de `docs/planes/2026-12-hugo-conversacional.md`).
 * Las reglas las pone el código, no Hugo:
 *
 * - Toda corrección lleva fuente: la cita verificada de un documento del
 *   expediente (queda como `expediente`) o que el equipo la dijo en el hilo
 *   (queda como `equipo`). Sin ninguna, no.
 * - Lo que escribió el equipo solo cambia si el equipo lo dice.
 * - Una corrección guarda el valor y la fuente de antes para deshacerla. Un
 *   vacío que se llena con una cita no tiene valor de antes: deshacer lo
 *   deja vacío, como un estimado.
 */
export function corregirCifras(
  presupuesto: Presupuesto,
  pedidas: readonly CorreccionPedida[],
  { autor, fecha, verificar }: { autor: string | null; fecha: string; verificar: VerificarCita },
): { anotadas: CifraEstimadaFase[]; rechazadas: string[] } {
  const actuales = new Map(cifrasDe(presupuesto).map((c) => [c.clave, c]));
  const anotadas: CifraEstimadaFase[] = [];
  const rechazadas: string[] = [];
  for (const { clave, valor, cita, dichoPorEquipo, motivo } of pedidas) {
    const cifra = actuales.get(clave.trim());
    if (!cifra) {
      rechazadas.push(`${clave}: no es una cifra del presupuesto o ya la cambiaste en esta llamada. Revisa leerCifrasPresupuesto.`);
      continue;
    }
    const donde = edicionCifraSchema.safeParse({ ...cifra.destino, valor });
    if (!donde.success) {
      rechazadas.push(`${clave}: el valor no sirve para ${cifra.etiqueta} (${cifra.medida}).`);
      continue;
    }
    if (cifra.valor === valor) {
      rechazadas.push(`${clave}: ${cifra.etiqueta} ya está en ese valor.`);
      continue;
    }
    const porEquipo = Boolean(dichoPorEquipo && autor);
    if (!cita && !porEquipo) {
      rechazadas.push(`${clave}: falta la fuente. Cita el documento del expediente, o usa dichoPorEquipo si el equipo te dijo la cifra. Para un vacío sin fuente está estimarCifras.`);
      continue;
    }
    if (cifra.fuente?.origen === "equipo" && !porEquipo) {
      rechazadas.push(`${clave}: ${cifra.etiqueta} la escribió el equipo. No la cambies por tu cuenta: cuéntale lo que dice el documento y que decida.`);
      continue;
    }
    let referencia = motivo.trim();
    if (cita) {
      // Un porcentaje suele estar escrito como 8 % y no como 0,08.
      const numeros = cifra.medida.startsWith("fracción") ? [valor, Math.round(valor * 10_000) / 100] : [valor];
      const verificada = verificar(cita, numeros);
      if ("error" in verificada) {
        rechazadas.push(`${clave}: ${verificada.error}`);
        continue;
      }
      const { documento, pagina, fragmento } = verificada.cita;
      referencia = `${documento}${pagina ? `, pág. ${pagina}` : ""}: «${fragmento}»`;
    }
    actuales.delete(cifra.clave);
    anotadas.push({
      donde: donde.data as CifraEstimadaFase["donde"],
      etiqueta: cifra.etiqueta,
      antes: cifra.fuente,
      ...(cifra.valor !== null && { valorAntes: cifra.valor }),
      fuente: porEquipo ? { origen: "equipo", referencia: `Lo dijo el equipo en el chat. ${referencia}`, fecha, en: new Date().toISOString() } : { origen: "expediente", referencia, fecha },
    });
  }
  return { anotadas, rechazadas };
}
