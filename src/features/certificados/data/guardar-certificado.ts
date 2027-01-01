import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados, type CertificadoRedactado, type PendienteCertificado } from "@/db/schema";
import { registrarDocumentoGenerado, VersionDocumentoDesactualizadaError, type ArchivoGenerado } from "@/features/expediente/data/registrar-documento-generado";
import { certificadosEnCorrida } from "./corrida-sigue";

/** Alguien cambió o quitó el certificado desde que se leyó su versión: no se sobrescribe. */
export class CertificadoDesactualizadoError extends Error {
  constructor() {
    super("El certificado cambió desde que leíste la guía. Vuelve a leer leerGuiaCertificado antes de entregarlo.");
  }
}

/**
 * Registra en el expediente el Word del documento y lo deja listo. Devuelve
 * la versión creada para extraer su texto.
 */
export async function guardarCertificado({
  proyectoId,
  id,
  documento,
  corrida,
  visto,
  versionDocumentoEsperada,
  autor = null,
  ...datos
}: {
  proyectoId: string;
  id: string;
  documento: ArchivoGenerado;
  /** La corrida que lo redactó (ver `marcarCertificados`): si la detuvieron, no se guarda. */
  corrida?: Date;
  /** Sin corrida de Hugo: el `updatedAt` que se leyó. Si la fila cambió o el equipo la quitó, no se guarda. */
  visto?: Date;
  /** Versión vigente del Word en el expediente al leer la guía (`null` si no había). Si cambió o se eliminó, no se guarda. */
  versionDocumentoEsperada?: string | null;
  /** Quien entregó el Word desde Claude: queda en `documentos.subido_por` y `versiones_documento.creada_por`. */
  autor?: string | null;
  contenido: CertificadoRedactado;
  pendientes: PendienteCertificado[];
  fuentes: string[];
  modelo: string;
  tokensEntrada: number;
  tokensSalida: number;
}) {
  return db.transaction(async (tx) => {
    const donde = and(eq(certificados.proyectoId, proyectoId), eq(certificados.id, id));
    // `updated_at` puede traer microsegundos, que una fecha de JavaScript pierde.
    const sinCambios = visto && and(donde, eq(certificados.descartado, false), sql`date_trunc('milliseconds', ${certificados.updatedAt}) = ${visto.toISOString()}::timestamptz`);
    const [actual] = await tx.select({ documentoId: certificados.documentoId }).from(certificados).where(corrida ? certificadosEnCorrida({ proyectoId, ids: [id], corrida }) : (sinCambios ?? donde)).for("update");
    if (!actual) {
      if (visto) throw new CertificadoDesactualizadoError();
      throw new Error(`El certificado ${id} no está preparado para el proyecto ${proyectoId}, o se detuvo`);
    }

    let principal: { documentoId: string; versionId: string };
    try {
      principal = await registrarDocumentoGenerado(tx, proyectoId, actual.documentoId, documento, autor, versionDocumentoEsperada);
    } catch (err) {
      if (err instanceof VersionDocumentoDesactualizadaError) throw new CertificadoDesactualizadoError();
      throw err;
    }
    await tx
      .update(certificados)
      .set({ ...datos, estado: "listo", error: null, versionGeneradaId: principal.versionId, documentoId: principal.documentoId, finalizadoEn: new Date() })
      .where(donde);
    return { versiones: [principal.versionId] };
  });
}
