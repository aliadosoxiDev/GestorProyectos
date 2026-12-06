import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";
import type { FilaBiblioteca } from "./listar-documentos-biblioteca";

/** Un archivo subido desde la app por su slug, sin su texto. Null si no existe. */
export async function obtenerDocumentoSubidoPorSlug(slug: string): Promise<FilaBiblioteca | null> {
  const fila = await db.query.documentosBiblioteca.findFirst({
    columns: { texto: false },
    where: eq(documentosBiblioteca.slug, slug),
  });
  return fila ?? null;
}
