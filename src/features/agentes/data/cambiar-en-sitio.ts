import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { evaluaciones, formulaciones, resultadosRequisito, type EdicionFase } from "@/db/schema";
import { mismoValor } from "../edicion";

type Transaccion = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Lleva un capítulo o un requisito de un lado de la edición al otro: de
 * `antes` a `despues` al guardar la respuesta de Hugo, y al revés al
 * deshacerla. Solo si la formulación o la evaluación sigue en revisión y lo
 * que hay ahora es lo que se espera encontrar: si alguien lo cambió después,
 * no se pisa. Bloquea la fila de la formulación o la evaluación.
 *
 * Un capítulo cambiado deja el PDF desactualizado hasta que se vuelve a armar:
 * mientras tanto el documento no se puede aprobar.
 */
export async function cambiarEnSitio(tx: Transaccion, edicion: EdicionFase, hacia: "despues" | "antes"): Promise<boolean> {
  const esperado = hacia === "despues" ? edicion.antes : edicion.despues;
  const nuevo = hacia === "despues" ? edicion.despues : edicion.antes;

  if (edicion.tipo === "capitulo") {
    const [fila] = await tx
      .select({ estado: formulaciones.estado, documento: formulaciones.documento })
      .from(formulaciones)
      .where(eq(formulaciones.id, edicion.formulacionId))
      .for("update");
    if (fila?.estado !== "esperando_revision" || !fila.documento) return false;
    const posicion = fila.documento.capitulos.findIndex((c) => c.id === edicion.capitulo);
    if (posicion === -1 || !mismoValor(fila.documento.capitulos[posicion], esperado)) return false;
    const capitulos = fila.documento.capitulos.with(posicion, nuevo as typeof edicion.antes);
    await tx
      .update(formulaciones)
      .set({ documento: { ...fila.documento, capitulos }, edicionesDocumento: sql`${formulaciones.edicionesDocumento} + 1`, errorPdf: null })
      .where(eq(formulaciones.id, edicion.formulacionId));
    return true;
  }

  const [evaluacion] = await tx.select({ estado: evaluaciones.estado }).from(evaluaciones).where(eq(evaluaciones.id, edicion.evaluacionId)).for("update");
  if (evaluacion?.estado !== "esperando_revision") return false;
  const donde = and(eq(resultadosRequisito.evaluacionId, edicion.evaluacionId), eq(resultadosRequisito.codigo, edicion.codigo));
  const [resultado] = await tx
    .select({
      veredicto: resultadosRequisito.veredicto,
      justificacion: resultadosRequisito.justificacion,
      accionRequerida: resultadosRequisito.accionRequerida,
      documentosSoporte: resultadosRequisito.documentosSoporte,
    })
    .from(resultadosRequisito)
    .where(donde)
    .for("update");
  if (!resultado || !mismoValor(resultado, esperado)) return false;
  await tx.update(resultadosRequisito).set(nuevo as typeof edicion.antes).where(donde);
  return true;
}
