import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Los documentos ya subidos con la misma huella SHA-256, del más reciente al más antiguo. */
export async function buscarPorHuella(sha256: string) {
  return db.query.documentosBiblioteca.findMany({
    columns: { id: true, slug: true, titulo: true, estado: true, updatedAt: true },
    where: eq(documentosBiblioteca.sha256, sha256),
    orderBy: desc(documentosBiblioteca.createdAt),
  });
}
