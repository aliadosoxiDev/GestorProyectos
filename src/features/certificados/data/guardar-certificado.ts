import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados, type CertificadoRedactado, type PendienteCertificado } from "@/db/schema";
import { certificadosEnCorrida } from "./corrida-sigue";
import { registrarEnExpediente, type Archivo } from "./registrar-en-expediente";

/**
 * Registra en el expediente el Word del documento y lo deja listo. Devuelve
 * la versión creada para extraer su texto.
 */
export async function guardarCertificado({
  proyectoId,
  id,
  documento,
  corrida,
  ...datos
}: {
  proyectoId: string;
  id: string;
  documento: Archivo;
  /** La corrida que lo redactó (ver `marcarCertificados`): si la detuvieron, no se guarda. */
  corrida?: Date;
  contenido: CertificadoRedactado;
  pendientes: PendienteCertificado[];
  fuentes: string[];
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}) {
  return db.transaction(async (tx) => {
    const donde = and(eq(certificados.proyectoId, proyectoId), eq(certificados.id, id));
    const [actual] = await tx.select({ documentoId: certificados.documentoId }).from(certificados).where(corrida ? certificadosEnCorrida({ proyectoId, ids: [id], corrida }) : donde).for("update");
    if (!actual) throw new Error(`El certificado ${id} no está preparado para el proyecto ${proyectoId}, o se detuvo`);

    const principal = await registrarEnExpediente(tx, proyectoId, actual.documentoId, documento);
    await tx
      .update(certificados)
      .set({ ...datos, estado: "listo", error: null, versionGeneradaId: principal.versionId, documentoId: principal.documentoId, finalizadoEn: new Date() })
      .where(donde);
    return { versiones: [principal.versionId] };
  });
}
