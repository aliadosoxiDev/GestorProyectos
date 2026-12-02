import "server-only";
import type { Documento, Requisito } from "@/db/schema";
import { descargarDocumento } from "@/lib/storage";
import { evaluarCompletitud, type EntradaEvaluador } from "./agente-evaluador";

/**
 * Descarga los documentos del expediente y se los pasa al agente evaluador.
 * Los binarios viven solo dentro de esta llamada: no deben salir de un paso
 * de Inngest porque su salida queda guardada y debe ser pequeña.
 */
export async function evaluarExpediente({
  proyecto,
  requisitos,
  documentos,
}: {
  proyecto: EntradaEvaluador["proyecto"];
  requisitos: Requisito[];
  documentos: Documento[];
}) {
  const contenidos = await Promise.all(
    documentos.map(async (d) => ({
      nombre: d.nombre,
      mimeType: d.mimeType,
      contenido: await descargarDocumento(d.storagePath),
    })),
  );

  const resultado = await evaluarCompletitud({ proyecto, requisitos, documentos: contenidos });
  if (resultado.finishReason !== "stop") {
    throw new Error(`El modelo terminó con finishReason=${resultado.finishReason}`);
  }
  return resultado;
}
