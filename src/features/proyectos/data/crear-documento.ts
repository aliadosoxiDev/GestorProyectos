import "server-only";
import { db } from "@/db";
import { documentos } from "@/db/schema";

export async function crearDocumento(valores: typeof documentos.$inferInsert) {
  await db.insert(documentos).values(valores);
}
