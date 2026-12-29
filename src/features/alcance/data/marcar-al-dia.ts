import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { alcances, type PiezaDelAlcance } from "@/db/schema";

/** Una persona revisó una pieza y dice que ya va con el alcance vigente. Vale hasta el siguiente cambio. */
export async function marcarAlDia({ proyectoId, pieza, nombre }: { proyectoId: string; pieza: PiezaDelAlcance; nombre: string }): Promise<void> {
  const marca = JSON.stringify({ [pieza]: { en: new Date().toISOString(), por: nombre } });
  await db.update(alcances).set({ alDia: sql`${alcances.alDia} || ${marca}::jsonb` }).where(eq(alcances.proyectoId, proyectoId));
}
