import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { novedadesVistas } from "@/db/schema";

/** Anota hasta qué publicación vio la persona. Nunca retrocede: una pestaña vieja no revive avisos ya cerrados. */
export async function marcarVistas(usuarioId: string, ultima: number) {
  await db
    .insert(novedadesVistas)
    .values({ usuarioId, ultima })
    .onConflictDoUpdate({
      target: novedadesVistas.usuarioId,
      set: { ultima: sql`greatest(${novedadesVistas.ultima}, excluded.ultima)`, updatedAt: new Date() },
    });
}
