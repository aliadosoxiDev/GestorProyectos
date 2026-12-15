import "server-only";
import { db } from "@/db";
import { carpetasBiblioteca } from "@/db/schema";
import type { CategoriaBiblioteca } from "@/db/schema";

/** Crea una carpeta de proyecto vacía. Si ya existe con ese nombre en la categoría, no hace nada. */
export async function crearCarpetaBiblioteca(datos: { categoria: CategoriaBiblioteca; nombre: string; creadoPor: string }) {
  await db.insert(carpetasBiblioteca).values(datos).onConflictDoNothing();
}
