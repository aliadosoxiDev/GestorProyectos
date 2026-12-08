import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/** Marca en qué paso van los agentes, para que la página lo muestre. */
export async function avanzarFormulacion({
  formulacionId,
  estado,
  rondas,
}: {
  formulacionId: string;
  estado: "redactando" | "validando" | "compilando";
  rondas?: number;
}) {
  await db
    .update(formulaciones)
    .set({ estado, ...(rondas !== undefined && { rondas }) })
    .where(eq(formulaciones.id, formulacionId));
}
