import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios } from "@/db/schema";

/** Devuelve false si la propuesta ya no estaba pendiente. */
export async function descartarPropuesta(id: string, revisadoPor: string) {
  const filas = await db
    .update(propuestasCriterios)
    .set({ estado: "descartada", revisadoPor })
    .where(and(eq(propuestasCriterios.id, id), eq(propuestasCriterios.estado, "pendiente")))
    .returning({ id: propuestasCriterios.id });
  return filas.length > 0;
}
