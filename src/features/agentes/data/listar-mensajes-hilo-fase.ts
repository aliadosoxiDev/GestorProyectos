import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajesFase } from "@/db/schema";
import { filaAMensajeFase } from "../mensajes";

/** Los mensajes de un hilo de fase, del más antiguo al más reciente. */
export async function listarMensajesHiloFase(hiloId: string) {
  const filas = await db
    .select()
    .from(mensajesFase)
    .where(eq(mensajesFase.hiloId, hiloId))
    .orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id));
  return filas.map(filaAMensajeFase);
}
