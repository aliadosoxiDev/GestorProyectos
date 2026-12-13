import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, type FaseHilo } from "@/db/schema";
import { TITULO_HILO_PRINCIPAL } from "@/features/conversaciones/mensajes-hilo";

/**
 * El hilo principal de una fase del proyecto, que se crea la primera vez que
 * hace falta. Si dos pedidos llegan a la vez, el índice único deja uno solo y
 * los dos reciben ese.
 */
export async function asegurarHiloPrincipal({ proyectoId, fase, creadoPor }: { proyectoId: string; fase: FaseHilo; creadoPor: string | null }) {
  await db
    .insert(hilos)
    .values({ proyectoId, fase, titulo: TITULO_HILO_PRINCIPAL, principal: true, creadoPor })
    .onConflictDoNothing();
  const hilo = await db.query.hilos.findFirst({
    where: and(eq(hilos.proyectoId, proyectoId), eq(hilos.fase, fase), eq(hilos.principal, true)),
  });
  if (!hilo) throw new Error("No se pudo abrir el hilo principal");
  return hilo;
}
