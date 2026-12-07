import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

/** Marca en qué paso van los agentes, para que la página lo muestre. */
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
  await db
    .update(ideaciones)
    .set({ estado, ...(investigacion !== undefined && { investigacion }), ...(rondas !== undefined && { rondas }) })
    .where(eq(ideaciones.id, ideacionId));
}
