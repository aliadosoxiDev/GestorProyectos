import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, type EstadoProyecto } from "@/db/schema";

/**
 * Cambia el estado solo si sigue en `origen`: si otra persona o el flujo de
 * evaluación lo movió entretanto, no pisa ese cambio. Devuelve null en ese caso.
 * `radicadoEn` undefined deja la fecha de radicación como está.
 */
export async function cambiarEstadoProyecto(id: string, origen: EstadoProyecto, destino: EstadoProyecto, radicadoEn?: Date | null) {
  const [proyecto] = await db
    .update(proyectos)
    .set({ estado: destino, ...(radicadoEn !== undefined && { radicadoEn }) })
    .where(and(eq(proyectos.id, id), eq(proyectos.estado, origen)))
    .returning({ id: proyectos.id });
  return proyecto ?? null;
}
