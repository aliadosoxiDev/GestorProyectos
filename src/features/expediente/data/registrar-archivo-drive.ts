import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { archivosDrive, documentos, versionesDocumento } from "@/db/schema";
import { agregarVersion } from "./crear-version-documento";

/**
 * Registra en el expediente un archivo descargado de la carpeta de Drive: si
 * es nuevo crea el documento (origen `drive`) con su versión 1, y si ya se
 * había copiado le agrega una versión, salvo que el contenido sea el mismo.
 * Actualiza el nombre, la ruta y la versión de Drive. Es idempotente: si el
 * paso de Inngest se reintenta, el archivo ya registrado entra como versión
 * igual. Devuelve `descartado` si el equipo quitó el documento del expediente.
 */
export async function registrarArchivoDrive({
  proyectoId,
  archivoId,
  ruta,
  nombre,
  versionDrive,
  md5,
  ...archivo
}: {
  proyectoId: string;
  archivoId: string;
  ruta: string;
  nombre: string;
  versionDrive: string;
  md5: string | null;
  storagePath: string;
  mimeType: string;
  tamanoBytes: number;
  sha256: string;
}): Promise<{ versionId: string; igual: boolean } | { descartado: true }> {
  return db.transaction(async (tx) => {
    const [copiado] = await tx
      .select({ id: archivosDrive.id, documentoId: archivosDrive.documentoId, eliminadoEn: documentos.eliminadoEn })
      .from(archivosDrive)
      .leftJoin(documentos, eq(documentos.id, archivosDrive.documentoId))
      .where(and(eq(archivosDrive.proyectoId, proyectoId), eq(archivosDrive.archivoId, archivoId)))
      .for("update", { of: archivosDrive });
    const estado = { ruta, versionDrive, md5, estado: "activo" as const };

    if (!copiado) {
      const [doc] = await tx
        .insert(documentos)
        .values({ proyectoId, nombre, origen: "drive", subidoPor: null })
        .returning({ id: documentos.id });
      const [version] = await tx
        .insert(versionesDocumento)
        .values({ documentoId: doc.id, numero: 1, ...archivo, creadaPor: null })
        .returning({ id: versionesDocumento.id });
      await tx.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, doc.id));
      await tx.insert(archivosDrive).values({ proyectoId, archivoId, documentoId: doc.id, ...estado });
      return { versionId: version.id, igual: false };
    }

    if (!copiado.documentoId || copiado.eliminadoEn) return { descartado: true };
    await tx.update(documentos).set({ nombre }).where(eq(documentos.id, copiado.documentoId));
    await tx.update(archivosDrive).set(estado).where(eq(archivosDrive.id, copiado.id));
    return agregarVersion(tx, { documentoId: copiado.documentoId, creadaPor: null, ...archivo });
  });
}
