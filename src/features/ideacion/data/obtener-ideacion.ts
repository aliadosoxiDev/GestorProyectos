import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

/** Una ideación por id. */
export async function obtenerIdeacion(ideacionId: string) {
  return db.query.ideaciones.findFirst({ where: eq(ideaciones.id, ideacionId) });
}
