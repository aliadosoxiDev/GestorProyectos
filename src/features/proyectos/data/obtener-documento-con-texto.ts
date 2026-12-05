import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos } from "@/db/schema";

/** Documento del proyecto junto con su texto extraído si ya existe. */
export async function obtenerDocumentoConTexto(proyectoId: string, documentoId: string) {
  const doc = await db.query.documentos.findFirst({
    where: and(eq(documentos.id, documentoId), eq(documentos.proyectoId, proyectoId)),
    columns: { id: true, nombre: true, mimeType: true, storagePath: true },
    with: {
      texto: {
        columns: { version: true, estado: true, paginas: true, texto: true },
      },
    },
  });
  return doc ?? null;
}
