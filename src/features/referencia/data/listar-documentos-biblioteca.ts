import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Los archivos subidos desde la app, del más antiguo al más reciente, sin su texto (puede pesar megas). */
export async function listarDocumentosBiblioteca() {
  return db.query.documentosBiblioteca.findMany({
    columns: { texto: false },
    orderBy: asc(documentosBiblioteca.createdAt),
  });
}

export type FilaBiblioteca = Awaited<ReturnType<typeof listarDocumentosBiblioteca>>[number];
