import "server-only";
import { z } from "zod";
import { corregirCifras } from "@/features/agentes/domain/correcciones";
import { lecturasDeCitas } from "@/features/agentes/server/lecturas-de-citas";
import { verificarCita } from "@/features/agentes/server/cita-expediente";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { alcanceConRevision } from "@/features/presupuesto/data/obtener-alcance-presupuesto";
import { cantidadesDistintas } from "@/features/presupuesto/domain/alcance-presupuesto";
import { hoyEnColombia } from "@/features/presupuesto/domain/fecha";
import { aplicarEdicion, edicionCifraSchema } from "@/features/presupuesto/domain/edicion";
import { IVA_INCLUIDO } from "@/features/presupuesto/domain/cotejo-precios";
import { precioSinIva } from "@/features/presupuesto/domain/cotizaciones";
import { cifrasDe } from "@/features/presupuesto/domain/vacios";
import { presupuestoSchema } from "@/features/presupuesto/schemas";
import { deProyecto } from "./herramienta-mcp";
import { cambioPresupuesto, cita, pedidoExplicito, cambio, versionEsperada } from "./cambios-claude";

/** La tabla de la app guarda una sola fuente para estos grupos de cifras. */
function grupo(clave: string) {
  const [campo, ...resto] = clave.split(":");
  if (["aiu", "fiducia"].includes(campo)) return campo;
  if (["factor", "administracion", "utilidad", "meses", "valor"].includes(campo)) return resto.join(":");
  return clave;
}

const esquema = z.object({
  versionEsperada,
  pedidoExplicito,
  cifras: z
    .array(
      z.strictObject({
        clave: z.string().trim().min(1),
        valor: z.number(),
        ivaIncluido: z
          .boolean()
          .optional()
          .describe("Para precios gravados o pólizas. Si el documento dice IVA incluido, envía el valor impreso y marca true. El código descuenta el IVA."),
        cita,
        motivo: z.string().trim().min(1),
      }),
    )
    .min(1)
    .max(25),
});
export const corregirPresupuesto = deProyecto(
  {
    nombre: "corregirPresupuesto",
    titulo: "Corregir cifras del presupuesto",
    descripcion: "Solo por pedido explícito. Usa claves y versión de leerPresupuesto. Todo el lote o nada.",
    escribe: true,
    idempotente: true,
    esquema,
  },
  async (id, entrada, usuario) => {
    const datos = esquema.parse(entrada);
    const solicitud = cambio(id, usuario, "presupuesto", datos);
    const anterior = await solicitud.previa();
    if (anterior) return anterior;
    const fila = await obtenerPresupuesto(id);
    if (!fila?.presupuesto || fila.version !== datos.versionEsperada || fila.estado === "armando") return cambioPresupuesto;
    const r = await lecturasDeCitas(
      id,
      datos.cifras.map((c) => c.cita),
    );
    const erroresIva: string[] = [];
    const gravadas = new Set(fila.presupuesto.componentes.flatMap((c) => c.partidas.filter((p) => p.aplicaIva).map((p) => "precio:" + p.id)));
    gravadas.add("polizas");
    const impresos = new Map<object, number>();
    const pedidas = datos.cifras.map((c, i) => {
      const cita = r.citas[i];
      if (c.ivaIncluido && !gravadas.has(c.clave)) erroresIva.push(c.clave + ": revisa el IVA en la app. Esta cifra no suma IVA por separado.");
      if ((c.clave.startsWith("precio:") || c.clave === "polizas") && IVA_INCLUIDO.test(cita.fragmento) && !c.ivaIncluido)
        erroresIva.push(c.clave + ": el fragmento dice IVA incluido. Envía el precio impreso y marca ivaIncluido true para descontarlo.");
      if (c.ivaIncluido) impresos.set(cita, c.valor);
      return { ...c, cita, valor: c.ivaIncluido ? precioSinIva(c.valor, "incluido") : c.valor };
    });
    const versiones: string[] = [];
    const { anotadas, rechazadas } = corregirCifras(fila.presupuesto, pedidas, {
      autor: null,
      fecha: hoyEnColombia(),
      verificar: (c, n) => {
        const impreso = impresos.get(c);
        const v = verificarCita(r.documentos, r.lecturas, c, impreso === undefined ? n : [impreso]);
        if ("cita" in v) versiones.push(v.cita.versionId);
        return v;
      },
    });
    const previas = cifrasDe(fila.presupuesto);
    for (const c of pedidas)
      if (previas.find((p) => p.clave === c.clave)?.fuente?.origen === "alcance") rechazadas.push(c.clave + ": corrige el alcance en la app.");
    if (rechazadas.length || r.errores.length || erroresIva.length)
      return {
        error: "No se guardó ninguna cifra.",
        errores: [...erroresIva, ...rechazadas.map((e) => e.replaceAll("leerCifrasPresupuesto", "leerPresupuesto")), ...r.errores.map((e) => e.error)],
      };
    const referencias = new Map<string, string[]>();
    for (const [i, c] of anotadas.entries()) {
      const k = grupo(pedidas[i].clave);
      referencias.set(k, [...(referencias.get(k) ?? []), c.etiqueta + ": " + c.fuente.referencia + " (" + pedidas[i].motivo + ")"]);
    }
    let presupuesto = fila.presupuesto;
    for (const [i, c] of anotadas.entries()) {
      c.fuente = {
        ...c.fuente,
        claudePor: usuario,
        referencia: referencias.get(grupo(pedidas[i].clave))!.join("\n"),
      };
      const siguiente = aplicarEdicion(presupuesto, edicionCifraSchema.parse(c.donde), c.fuente);
      if (!siguiente) return { error: pedidas[i].clave + ": no se pudo aplicar. No se guardó ninguna cifra." };
      presupuesto = siguiente;
    }
    const finales = cifrasDe(presupuesto);
    const errores = pedidas
      .filter((c) => finales.find((f) => f.clave === c.clave)?.valor !== c.valor)
      .map((c) => c.clave + ": otra operación cambió la cifra.");
    const { alcance, revision } = await alcanceConRevision(id);
    for (const { partidas } of cantidadesDistintas(presupuesto, alcance))
      for (const p of partidas) if (pedidas.some((c) => c.clave === "cantidad:" + p.id)) errores.push("cantidad:" + p.id + ": contradice el alcance.");
    if (errores.length) return { error: "No se guardó ninguna cifra.", errores };
    presupuestoSchema.parse(presupuesto);
    const resultado = await solicitud.aplicar(
      { tipo: "presupuesto", proyectoId: id, cifras: anotadas },
      anotadas.map((c) => c.etiqueta + ": " + c.donde.valor).join("\n"),
      {
        versiones,
        revision,
      },
    );
    return { ...resultado, avisoCitas: "Se comprobó el número en el fragmento. Verifica que corresponda al concepto y a la unidad." };
  },
);
