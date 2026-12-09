import "server-only";
import { and, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { ESTADOS_IDEACION_ABIERTOS, ESTADOS_IDEACION_TRABAJANDO, ideaciones } from "@/db/schema";

/**
 * La ideación falló o fue detenida. El proyecto sigue en ideación.
 * Solo toca una ideación abierta: una que ya terminó o se dio por vencida no
 * cambia. Con `sinAvanzarDesde`, solo vence las que estaban trabajando y no
 * avanzaron desde entonces (nunca las que esperan respuestas del equipo).
 * Devuelve si la marcó.
 */
export async function marcarIdeacionFallida({
  ideacionId,
  error,
  sinAvanzarDesde,
}: {
  ideacionId: string;
  error: string;
  sinAvanzarDesde?: Date;
}) {
  const estados = sinAvanzarDesde ? ESTADOS_IDEACION_TRABAJANDO : ESTADOS_IDEACION_ABIERTOS;
  const marcadas = await db
    .update(ideaciones)
    .set({ estado: "fallida", error, finalizadaEn: new Date() })
    .where(
      and(
        eq(ideaciones.id, ideacionId),
        inArray(ideaciones.estado, [...estados]),
        sinAvanzarDesde && lt(ideaciones.updatedAt, sinAvanzarDesde),
      ),
    )
    .returning({ id: ideaciones.id });
  return marcadas.length > 0;
}
