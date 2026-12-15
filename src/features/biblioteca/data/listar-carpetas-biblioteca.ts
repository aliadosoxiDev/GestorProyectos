import "server-only";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import { carpetasBiblioteca } from "@/db/schema";

/** Las carpetas de proyecto creadas a mano, con o sin archivos. */
export async function listarCarpetasBiblioteca() {
  return db
    .select({ categoria: carpetasBiblioteca.categoria, nombre: carpetasBiblioteca.nombre })
    .from(carpetasBiblioteca)
    .orderBy(asc(carpetasBiblioteca.nombre));
}
