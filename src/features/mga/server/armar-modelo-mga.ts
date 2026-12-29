import "server-only";
import type { MotivoVersionModelo } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { buscarFragmentosConNumero } from "../data/buscar-fragmentos-con-numero";
import { guardarModeloMga } from "../data/guardar-modelo-mga";
import { obtenerFuentesModelo } from "../data/obtener-fuentes-modelo";
import { obtenerModeloMga } from "../data/obtener-modelo-mga";
import { registrarVersionModeloMga } from "../data/registrar-version-modelo-mga";
import { armarModelo, fuentesDe, hayFuentes, type FuentesArmado } from "../domain/armado";
import { citaDesdeFuente, formasDeNumero } from "../domain/respaldo";

/**
 * Arma o vuelve a armar el modelo MGA con lo que ya existe del proyecto (la
 * idea aprobada, los árboles de la formulación y el presupuesto), conservando
 * ids y lo que una persona fijó. Las metas que cuentan sedes o unidades salen
 * del alcance confirmado. Sin modelo y sin ninguna fuente no crea nada.
 * Si alguien guardó en el medio, vuelve a leer y lo intenta otra vez.
 * Devuelve la versión guardada, o null si no había de donde armarlo.
 */
export async function armarModeloMga(proyectoId: string): Promise<number | null> {
  for (let intento = 0; intento < 2; intento++) {
    // Desde antes de leer: un cambio del alcance confirmado mientras se arma no alcanza a entrar.
    const ahora = new Date();
    const [fuentes, actual] = await Promise.all([obtenerFuentesModelo(proyectoId), obtenerModeloMga(proyectoId)]);
    if (!fuentes || (!actual && !hayFuentes(fuentes))) return null;

    const modelo = await respaldarPoblacionDeLaIdea(proyectoId, armarModelo(fuentes, actual?.modelo ?? null, ahora), fuentes);
    const resultado = await guardarModeloMga({
      proyectoId,
      modelo,
      fuentes: { ...fuentesDe(fuentes), armadoEn: ahora.toISOString() },
      version: actual?.version ?? 0,
      actualizadoPor: null,
    });
    if (resultado.guardado) return resultado.version;
  }
  throw new Error("El modelo MGA cambió mientras se armaba. Intenta de nuevo.");
}

/**
 * La población objetivo que trae la idea queda con fuente si Hugo nombró en
 * ella un documento del expediente y ese documento trae la cifra como número
 * suelto (`citaDesdeFuente`). Lo comprueba el código: si no, sigue sin
 * respaldo con la fuente como nota.
 */
async function respaldarPoblacionDeLaIdea(proyectoId: string, modelo: ModeloMga, fuentes: FuentesArmado): Promise<ModeloMga> {
  const objetivo = modelo.identificacion.poblacion.objetivo;
  const fuente = fuentes.idea?.perfil.poblacion.fuente ?? null;
  if (objetivo.valor === null || objetivo.respaldo.tipo !== "sin_respaldo" || !fuente) return modelo;
  const cita = citaDesdeFuente(fuente, objetivo.valor, await buscarFragmentosConNumero(proyectoId, formasDeNumero(objetivo.valor)));
  if (!cita) return modelo;
  const poblacion = { ...modelo.identificacion.poblacion, objetivo: { ...objetivo, respaldo: { tipo: "con_fuente" as const, cita } } };
  return { ...modelo, identificacion: { ...modelo.identificacion, poblacion } };
}

/**
 * Arma el modelo después de aprobar la idea. Un fallo no deshace la
 * aprobación: queda en el registro y el modelo se puede armar desde el panel.
 */
export async function armarModeloMgaSinBloquear(proyectoId: string): Promise<void> {
  await armarModeloMga(proyectoId).catch((err: unknown) => console.error("armarModeloMga: no se pudo armar el modelo:", err));
}

/**
 * Foto inmutable del modelo al aprobar el documento técnico, al declarar el
 * proyecto listo, al radicarlo o al responder observaciones de la radicación.
 * Si todavía no tenía modelo, lo arma antes con lo que haya. Devuelve el id
 * de la foto, o null si no se pudo: el fallo queda en el registro y no
 * deshace la acción que la pidió, que ya ocurrió.
 */
export async function fotografiarModeloMga(
  proyectoId: string,
  motivo: MotivoVersionModelo,
  creadaPor: string | null,
  nota: string | null = null,
): Promise<string | null> {
  try {
    if (!(await obtenerModeloMga(proyectoId))) await armarModeloMga(proyectoId);
    return (await registrarVersionModeloMga({ proyectoId, motivo, creadaPor, nota }))?.id ?? null;
  } catch (err) {
    console.error(`fotografiarModeloMga: no se pudo guardar la foto (${motivo}):`, err);
    return null;
  }
}
