import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/** La formulación falló definitivamente. El proyecto sigue en formulación. */
export async function marcarFormulacionFallida({ formulacionId, error }: { formulacionId: string; error: string }) {
  await db
    .update(formulaciones)
    .set({ estado: "fallida", error, finalizadaEn: new Date() })
    .where(eq(formulaciones.id, formulacionId));
}
