import "server-only";
import { db } from "@/db";

/** Estado de todas las fuentes oficiales sincronizadas con la biblioteca. */
export async function listarSincronizacionesBiblioteca() {
  return db.query.sincronizacionesBiblioteca.findMany();
}
