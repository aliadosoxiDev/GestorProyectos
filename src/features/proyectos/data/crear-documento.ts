import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos, versionesDocumento, type OrigenDocumento } from "@/db/schema";

type Archivo = { storagePath: string; mimeType: string; tamanoBytes: number; sha256?: string | null };

/** Registra el documento con su versión 1 y devuelve los ids de ambos. */
export async function crearDocumento({
  proyectoId,
  nombre,
  subidoPor,
  origen = "manual",
  ...archivo
}: Archivo & { proyectoId: string; nombre: string; subidoPor: string | null; origen?: OrigenDocumento }) {
  return db.transaction(async (tx) => {
    const [doc] = await tx.insert(documentos).values({ proyectoId, nombre, origen, subidoPor }).returning({ id: documentos.id });
    const [version] = await tx
      .insert(versionesDocumento)
      .values({ documentoId: doc.id, numero: 1, ...archivo, creadaPor: subidoPor })
      .returning({ id: versionesDocumento.id });
    await tx.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, doc.id));
    return { id: doc.id, versionId: version.id };
  });
}
