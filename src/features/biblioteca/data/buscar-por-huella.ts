import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Busca un documento ya subido con la misma huella SHA-256. Null si no hay ninguno. */
export async function buscarPorHuella(sha256: string) {
  const fila = await db.query.documentosBiblioteca.findFirst({
    columns: { id: true, slug: true, titulo: true },
    where: eq(documentosBiblioteca.sha256, sha256),
  });
  return fila ?? null;
}
