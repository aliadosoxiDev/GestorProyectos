import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { sincronizacionesBiblioteca } from "@/db/schema";

/** Estado de la sincronización de una fuente externa de la biblioteca. */
export async function obtenerSincronizacionBiblioteca(fuente: string) {
  return (
    (await db.query.sincronizacionesBiblioteca.findFirst({
      where: eq(sincronizacionesBiblioteca.fuente, fuente),
    })) ?? null
  );
}
