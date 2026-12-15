import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Lo que Hugo necesita leer para clasificar y ubicar un archivo recién extraído. */
export async function obtenerParaClasificar(id: string) {
  const fila = await db.query.documentosBiblioteca.findFirst({
    columns: { id: true, archivo: true, titulo: true, descripcion: true, texto: true, estado: true, categoria: true, proyecto: true },
    where: eq(documentosBiblioteca.id, id),
  });
  return fila ?? null;
}
