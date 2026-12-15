import "server-only";
import { asc, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { documentosBiblioteca } from "@/db/schema";

/** Los proyectos que ya tienen subcarpeta, con su categoría: Hugo reutiliza el nombre al ubicar un archivo nuevo. */
export async function listarProyectosBiblioteca() {
  return db
    .selectDistinct({ categoria: documentosBiblioteca.categoria, proyecto: documentosBiblioteca.proyecto })
    .from(documentosBiblioteca)
    .where(isNotNull(documentosBiblioteca.proyecto))
    .orderBy(asc(documentosBiblioteca.proyecto))
    .then((filas) => filas.flatMap((f) => (f.proyecto ? [{ categoria: f.categoria, proyecto: f.proyecto }] : [])));
}
