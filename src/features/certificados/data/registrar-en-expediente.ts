import "server-only";
import { and, eq, isNull, max } from "drizzle-orm";
import type { db } from "@/db";
import { documentos, versionesDocumento } from "@/db/schema";

export type Archivo = { nombre: string; storagePath: string; mimeType: string; tamanoBytes: number };

export type Transaccion = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Deja el archivo en el expediente: si el documento de una corrida anterior
 * sigue ahí, el nuevo queda como su versión siguiente y la anterior se
 * conserva, como al reemplazar un documento a mano. Si alguien lo quitó, crea
 * uno nuevo.
 */
export async function registrarEnExpediente(tx: Transaccion, proyectoId: string, anterior: string | null, { nombre, ...archivo }: Archivo) {
  const [vigente] = anterior
    ? await tx
        .select({ id: documentos.id })
        .from(documentos)
        .where(and(eq(documentos.id, anterior), isNull(documentos.eliminadoEn)))
        .for("update")
    : [];

  let documentoId: string;
  let numero = 1;
  if (vigente) {
    documentoId = vigente.id;
    const [{ ultimo }] = await tx
      .select({ ultimo: max(versionesDocumento.numero) })
      .from(versionesDocumento)
      .where(eq(versionesDocumento.documentoId, documentoId));
    numero = (ultimo ?? 0) + 1;
    await tx.update(documentos).set({ nombre }).where(eq(documentos.id, documentoId));
  } else {
    const [nuevo] = await tx.insert(documentos).values({ proyectoId, nombre, subidoPor: null }).returning({ id: documentos.id });
    documentoId = nuevo.id;
  }

  const [version] = await tx
    .insert(versionesDocumento)
    .values({ documentoId, numero, ...archivo, creadaPor: null })
    .returning({ id: versionesDocumento.id });
  await tx.update(documentos).set({ versionActualId: version.id }).where(eq(documentos.id, documentoId));
  return { documentoId, versionId: version.id };
}
