import "server-only";
import { db } from "@/db";
import { documentos } from "@/db/schema";

/** Registra el documento y devuelve su id. */
export async function crearDocumento(valores: typeof documentos.$inferInsert) {
  const [doc] = await db.insert(documentos).values(valores).returning({ id: documentos.id });
  return doc;
}
