import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados, type CertificadoRedactado } from "@/db/schema";
import { registrarEnExpediente, type Archivo } from "./registrar-en-expediente";

/**
 * Registra en el expediente el Word del documento y lo deja listo. Devuelve
 * la versión creada para extraer su texto.
 */
export async function guardarCertificado({
  proyectoId,
  id,
  documento,
  ...datos
}: {
  proyectoId: string;
  id: string;
  documento: Archivo;
  contenido: CertificadoRedactado;
  pendientes: string[];
  fuentes: string[];
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}) {
  return db.transaction(async (tx) => {
    const donde = and(eq(certificados.proyectoId, proyectoId), eq(certificados.id, id));
    const [actual] = await tx.select({ documentoId: certificados.documentoId }).from(certificados).where(donde);
    if (!actual) throw new Error(`El certificado ${id} no está preparado para el proyecto ${proyectoId}`);

    const principal = await registrarEnExpediente(tx, proyectoId, actual.documentoId, documento);
    await tx
      .update(certificados)
      .set({ ...datos, estado: "listo", error: null, versionGeneradaId: principal.versionId, documentoId: principal.documentoId, finalizadoEn: new Date() })
      .where(donde);
    return { versiones: [principal.versionId] };
  });
}
