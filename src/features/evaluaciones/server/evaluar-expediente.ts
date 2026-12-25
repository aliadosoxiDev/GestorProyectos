import "server-only";
import type { Requisito } from "@/db/schema";
import { entradasExpediente, type DocumentoConTexto } from "@/features/expediente/server/textos-expediente";
import { aplicarLotes, type LecturaLotes } from "./lotes";
import { compactarEntradas } from "../domain/libro-compacto";
import { descargarDocumento } from "@/lib/storage";
import { evaluarCompletitud, type EntradaEvaluador } from "./agente-evaluador";

/**
 * Prepara los documentos del expediente (texto guardado y, si van como
 * archivo, el binario) y se los pasa al agente evaluador.
 * Los binarios viven solo dentro de esta llamada: no deben salir de un paso
 * de Inngest porque su salida queda guardada y debe ser pequeña.
 */
export async function evaluarExpediente({
  proyecto,
  requisitos,
  documentos,
  presupuesto,
  criterios,
  corrida,
  lectura,
  abortSignal,
}: {
  proyecto: EntradaEvaluador["proyecto"];
  requisitos: Requisito[];
  documentos: DocumentoConTexto[];
  presupuesto: EntradaEvaluador["presupuesto"];
  criterios: EntradaEvaluador["criterios"];
  /** Número de la corrida dentro de la evaluación (ver `consolidarCorridas`). */
  corrida?: number;
  lectura?: LecturaLotes;
  abortSignal?: AbortSignal;
}) {
  // Los libros grandes llegan compactados, igual que a la lectura por lotes.
  const { entradas, compactadas } = compactarEntradas(await entradasExpediente(documentos, descargarDocumento));
  const seleccion = lectura ? aplicarLotes(entradas, lectura) : entradas;
  const resultado = await evaluarCompletitud({ proyecto, requisitos, documentos: seleccion, presupuesto, criterios }, { corrida, abortSignal });
  if (resultado.finishReason !== "stop") {
    throw new Error(`El modelo terminó con finishReason=${resultado.finishReason}`);
  }
  const cobertura = resultado.cobertura.map((estado, i) => {
    // Un libro con pestañas resumidas no llegó completo aunque su texto quepa.
    if (seleccion[i] === entradas[i]) return compactadas[i] && estado === "texto" ? "recortado" as const : estado;
    if (estado !== "texto") throw new Error("La selección de evidencias no llegó íntegra al dictamen.");
    return "lotes" as const;
  });
  return { ...resultado, cobertura };
}
