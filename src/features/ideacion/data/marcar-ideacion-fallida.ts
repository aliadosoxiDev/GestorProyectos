import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

/** La ideación falló definitivamente. El proyecto sigue en ideación. */
export async function marcarIdeacionFallida({ ideacionId, error }: { ideacionId: string; error: string }) {
  await db.update(ideaciones).set({ estado: "fallida", error, finalizadaEn: new Date() }).where(eq(ideaciones.id, ideacionId));
}
