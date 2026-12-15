import "server-only";
import type { Requisito } from "@/db/schema";
import { entradasExpediente, type DocumentoConTexto } from "@/features/proyectos/server/textos-expediente";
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
}: {
  proyecto: EntradaEvaluador["proyecto"];
  requisitos: Requisito[];
  documentos: DocumentoConTexto[];
  presupuesto: EntradaEvaluador["presupuesto"];
  criterios: EntradaEvaluador["criterios"];
  /** Número de la corrida dentro de la evaluación (ver `consolidarCorridas`). */
  corrida?: number;
}) {
  const entradas = await entradasExpediente(documentos, descargarDocumento);
  const resultado = await evaluarCompletitud({ proyecto, requisitos, documentos: entradas, presupuesto, criterios }, { corrida });
  if (resultado.finishReason !== "stop") {
    throw new Error(`El modelo terminó con finishReason=${resultado.finishReason}`);
  }
  return resultado;
}
