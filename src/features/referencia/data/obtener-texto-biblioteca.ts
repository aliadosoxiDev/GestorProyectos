import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Texto extraído de un archivo subido desde la app. Null si no existe o no tiene texto. */
export async function obtenerTextoBiblioteca(id: string): Promise<string | null> {
  const [fila] = await db
    .select({ texto: documentosBiblioteca.texto })
    .from(documentosBiblioteca)
    .where(eq(documentosBiblioteca.id, id))
    .limit(1);
  return fila?.texto ?? null;
}
