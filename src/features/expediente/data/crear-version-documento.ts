import "server-only";
import { and, eq, isNull, max } from "drizzle-orm";
import { db } from "@/db";
import { documentos, versionesDocumento, type OrigenDocumento } from "@/db/schema";

export type Transaccion = Parameters<Parameters<typeof db.transaction>[0]>[0];

type ArchivoVersion = { storagePath: string; mimeType: string; tamanoBytes: number; sha256: string | null };

/**
 * Dentro de una transacción que ya bloqueó el documento: crea su versión
 * siguiente y la deja como actual. Si el SHA-256 coincide con el de la versión
 * actual no crea nada y devuelve `igual`.
 */
export async function agregarVersion(
  tx: Transaccion,
  { documentoId, creadaPor, ...archivo }: ArchivoVersion & { documentoId: string; creadaPor: string | null },
): Promise<{ versionId: string; igual: boolean }> {
  const [doc] = await tx.select({ versionActualId: documentos.versionActualId }).from(documentos).where(eq(documentos.id, documentoId));
  if (archivo.sha256 && doc?.versionActualId) {
    const [actual] = await tx
      .select({ sha256: versionesDocumento.sha256 })
      .from(versionesDocumento)
      .where(eq(versionesDocumento.id, doc.versionActualId));
    if (actual?.sha256 === archivo.sha256) return { versionId: doc.versionActualId, igual: true };
  }

  const [{ ultimo }] = await tx
    .select({ ultimo: max(versionesDocumento.numero) })
    .from(versionesDocumento)
    .where(eq(versionesDocumento.documentoId, documentoId));
  const [version] = await tx
    .insert(versionesDocumento)
    .values({ documentoId, numero: (ultimo ?? 0) + 1, ...archivo, creadaPor })
    .returning({ id: versionesDocumento.id });
  await tx.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, documentoId));
  return { versionId: version.id, igual: false };
}

/**
 * Reemplaza el archivo de un documento vigente con una versión nueva y la deja
 * como actual. La anterior se conserva: puede citarla una evaluación. Si el
 * SHA-256 coincide con el de la versión actual no crea nada y devuelve
 * `igual`. Null si el documento no es del proyecto, ya se eliminó o tiene
 * otro origen: los que vienen de Drive solo los cambia la sincronización.
 */
export async function crearVersionDocumento({
  proyectoId,
  documentoId,
  origen,
  creadaPor,
  ...archivo
}: ArchivoVersion & {
  proyectoId: string;
  documentoId: string;
  origen: OrigenDocumento;
  creadaPor: string | null;
}): Promise<{ versionId: string; igual: boolean } | null> {
  return db.transaction(async (tx) => {
    // Bloquea el documento: dos reemplazos a la vez no pueden tomar el mismo número.
    const [doc] = await tx
      .select({ id: documentos.id })
      .from(documentos)
      .where(
        and(
          eq(documentos.id, documentoId),
          eq(documentos.proyectoId, proyectoId),
          eq(documentos.origen, origen),
          isNull(documentos.eliminadoEn),
        ),
      )
      .for("update");
    if (!doc) return null;
    return agregarVersion(tx, { documentoId, creadaPor, ...archivo });
  });
}
