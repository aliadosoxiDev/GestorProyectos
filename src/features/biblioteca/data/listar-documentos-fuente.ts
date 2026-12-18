import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Documentos de la biblioteca sincronizados desde una fuente externa dada (sin su texto). */
export async function listarDocumentosFuente(fuenteExterna: string) {
  return db.query.documentosBiblioteca.findMany({
    where: eq(documentosBiblioteca.fuenteExterna, fuenteExterna),
    columns: { texto: false },
  });
}

export type DocumentoFuente = Awaited<ReturnType<typeof listarDocumentosFuente>>[number];
