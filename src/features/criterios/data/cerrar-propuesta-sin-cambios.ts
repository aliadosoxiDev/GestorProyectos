import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios } from "@/db/schema";

/** Hugo no encontró nada nuevo en el proyecto: la propuesta se cierra sin pedir revisión. */
export async function cerrarPropuestaSinCambios(id: string, resumen: string) {
  await db
    .update(propuestasCriterios)
    .set({ estado: "descartada", resumen })
    .where(and(eq(propuestasCriterios.id, id), eq(propuestasCriterios.estado, "en_curso")));
}
