import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_FORMULACION_EN_PROCESO, formulaciones } from "@/db/schema";

/**
 * Marca en qué paso van los agentes, para que la página lo muestre. Devuelve
 * false si la formulación ya no está en proceso (se dio por vencida o falló):
 * la corrida no debe seguir.
 */
export async function avanzarFormulacion({
  formulacionId,
  estado,
  rondas,
}: {
  formulacionId: string;
  estado: "redactando" | "validando" | "compilando";
  rondas?: number;
}) {
  const avanzadas = await db
    .update(formulaciones)
    .set({ estado, ...(rondas !== undefined && { rondas }) })
    .where(and(eq(formulaciones.id, formulacionId), inArray(formulaciones.estado, [...ESTADOS_FORMULACION_EN_PROCESO])))
    .returning({ id: formulaciones.id });
  return avanzadas.length > 0;
}
