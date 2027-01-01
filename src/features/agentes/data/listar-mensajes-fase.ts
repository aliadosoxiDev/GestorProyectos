import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajeParaChat } from "@/db/mensaje-para-chat";
import { hilos, mensajesFase, type FaseHilo } from "@/db/schema";
import { filaAMensajeFase } from "../mensajes";

/** Los mensajes de todos los hilos de una fase del proyecto, del más antiguo al más reciente. */
export async function listarMensajesFase(proyectoId: string, fase: FaseHilo) {
  const filas = await db
    .select({ mensaje: mensajeParaChat })
    .from(mensajesFase)
    .innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId))
    .where(and(eq(hilos.proyectoId, proyectoId), eq(hilos.fase, fase)))
    .orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id));
  return filas.map((f) => filaAMensajeFase(f.mensaje));
}
