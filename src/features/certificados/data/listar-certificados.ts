import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

const columnasDocumento = {
  columns: { id: true, nombre: true, eliminadoEn: true },
  with: { versionActual: { columns: { mimeType: true, tamanoBytes: true } } },
} as const;

type DocumentoFila = { id: string; nombre: string; eliminadoEn: Date | null; versionActual: { mimeType: string; tamanoBytes: number } | null } | null;

/** Un documento que alguien quitó del expediente ya no es del certificado. */
const vigente = (d: DocumentoFila) => (d && !d.eliminadoEn && d.versionActual ? { id: d.id, nombre: d.nombre, ...d.versionActual } : null);

/** Los certificados del proyecto con el Word y el anexo que dejaron en el expediente. */
export async function listarCertificados(proyectoId: string) {
  const filas = await db.query.certificados.findMany({
    where: eq(certificados.proyectoId, proyectoId),
    orderBy: [asc(certificados.createdAt)],
    columns: { contenido: false },
    with: { documento: columnasDocumento, anexo: columnasDocumento },
  });
  return filas.map(({ documento, anexo, ...c }) => ({ ...c, documento: vigente(documento), anexo: vigente(anexo) }));
}

export type CertificadoListado = Awaited<ReturnType<typeof listarCertificados>>[number];
