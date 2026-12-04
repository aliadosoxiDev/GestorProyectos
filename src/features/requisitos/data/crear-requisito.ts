import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";
import type { Catalogo } from "@/features/proyectos/catalogo";
import type { DatosRequisito } from "../schemas";

/**
 * Agrega un requisito al final de la lista. Devuelve null si el código ya
 * existe en ella (el índice único lo garantiza aunque dos personas lo creen a la vez).
 */
export async function crearRequisito(catalogo: Catalogo, datos: DatosRequisito) {
  const { modalidad, opcion, fase } = catalogo;
  const siguiente = db
    .select({ orden: sql<number>`coalesce(max(${requisitos.orden}), 0) + 1` })
    .from(requisitos)
    .where(and(eq(requisitos.modalidad, modalidad), eq(requisitos.opcion, opcion), eq(requisitos.fase, fase)));

  const [fila] = await db
    .insert(requisitos)
    .values({ ...catalogo, ...datos, orden: sql`(${siguiente})` })
    .onConflictDoNothing()
    .returning({ id: requisitos.id });
  return fila ?? null;
}
