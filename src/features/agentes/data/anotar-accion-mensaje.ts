import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { mensajesFase, type AccionMensajeFase } from "@/db/schema";

/** Deja en el mensaje de Hugo cómo terminó la acción que lanzó: si se lanzó o por qué no. */
export async function anotarAccionMensaje(mensajeId: string, accion: AccionMensajeFase) {
  await db
    .update(mensajesFase)
    .set({ datos: sql`${mensajesFase.datos} || ${JSON.stringify({ accion })}::jsonb` })
    .where(eq(mensajesFase.id, mensajeId));
}
