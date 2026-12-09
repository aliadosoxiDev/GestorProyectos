import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_IDEACION_TRABAJANDO, ideaciones } from "@/db/schema";

/**
 * Marca en qué paso van los agentes, para que la página lo muestre. Devuelve
 * false si la ideación ya no está trabajando (se canceló, se dio por vencida
 * o falló): la corrida no debe seguir.
 */
export async function avanzarIdeacion({
  ideacionId,
  estado,
  investigacion,
  rondas,
}: {
  ideacionId: string;
  estado: "investigando" | "ideando" | "validando";
  /** El informe de la búsqueda en internet, apenas está listo. */
  investigacion?: string | null;
  rondas?: number;
}) {
  const avanzadas = await db
    .update(ideaciones)
    .set({ estado, ...(investigacion !== undefined && { investigacion }), ...(rondas !== undefined && { rondas }) })
    .where(and(eq(ideaciones.id, ideacionId), inArray(ideaciones.estado, [...ESTADOS_IDEACION_TRABAJANDO])))
    .returning({ id: ideaciones.id });
  return avanzadas.length > 0;
}
