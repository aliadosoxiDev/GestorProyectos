import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, type EventoIdea } from "@/db/schema";

/** Agrega a la traza de la ideación lo que acaba de hacer el agente. */
export async function anotarTrazaIdea({ ideacionId, eventos }: { ideacionId: string; eventos: EventoIdea[] }) {
  if (eventos.length === 0) return;
  await db
    .update(ideaciones)
    .set({ traza: sql`${ideaciones.traza} || ${JSON.stringify(eventos)}::jsonb` })
    .where(eq(ideaciones.id, ideacionId));
}
