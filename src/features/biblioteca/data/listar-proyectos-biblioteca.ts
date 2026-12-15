import "server-only";
import { isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { carpetasBiblioteca, documentosBiblioteca, type CategoriaBiblioteca } from "@/db/schema";

/**
 * Los proyectos que ya tienen subcarpeta, con su categoría: los que nombran
 * los archivos y los creados a mano, aunque estén vacíos. Hugo reutiliza el
 * nombre al ubicar un archivo nuevo.
 */
export async function listarProyectosBiblioteca(): Promise<{ categoria: CategoriaBiblioteca; proyecto: string }[]> {
  const [deArchivos, aMano] = await Promise.all([
    db
      .selectDistinct({ categoria: documentosBiblioteca.categoria, proyecto: documentosBiblioteca.proyecto })
      .from(documentosBiblioteca)
      .where(isNotNull(documentosBiblioteca.proyecto)),
    db.select({ categoria: carpetasBiblioteca.categoria, proyecto: carpetasBiblioteca.nombre }).from(carpetasBiblioteca),
  ]);
  const unicos = new Map<string, { categoria: CategoriaBiblioteca; proyecto: string }>();
  for (const { categoria, proyecto } of [...deArchivos, ...aMano]) {
    if (proyecto) unicos.set(`${categoria}/${proyecto}`, { categoria, proyecto });
  }
  return [...unicos.values()].sort((a, b) => a.proyecto.localeCompare(b.proyecto, "es"));
}
