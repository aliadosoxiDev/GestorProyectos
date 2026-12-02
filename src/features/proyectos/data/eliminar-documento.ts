import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentos } from "@/db/schema";

/** Borra la fila y devuelve la ruta del archivo para que quien llame lo quite de Storage. */
export async function eliminarDocumento(id: string) {
  const [doc] = await db
    .delete(documentos)
    .where(eq(documentos.id, id))
    .returning({ storagePath: documentos.storagePath });
  return doc ?? null;
}
