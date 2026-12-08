import "server-only";
import { and, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_FORMULACION_EN_PROCESO, formulaciones } from "@/db/schema";

/**
 * La formulación falló definitivamente. El proyecto sigue en formulación.
 * Solo toca una formulación en proceso: una que ya terminó o se dio por
 * vencida no cambia. Con `sinAvanzarDesde`, solo si no avanzó desde entonces.
 * Devuelve si la marcó.
 */
export async function marcarFormulacionFallida({
  formulacionId,
  error,
  sinAvanzarDesde,
}: {
  formulacionId: string;
  error: string;
  sinAvanzarDesde?: Date;
}) {
  const marcadas = await db
    .update(formulaciones)
    .set({ estado: "fallida", error, finalizadaEn: new Date() })
    .where(
      and(
        eq(formulaciones.id, formulacionId),
        inArray(formulaciones.estado, [...ESTADOS_FORMULACION_EN_PROCESO]),
        sinAvanzarDesde && lt(formulaciones.updatedAt, sinAvanzarDesde),
      ),
    )
    .returning({ id: formulaciones.id });
  return marcadas.length > 0;
}
