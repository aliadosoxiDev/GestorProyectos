import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajeParaChat } from "@/db/mensaje-para-chat";
import { hilos, mensajesFase } from "@/db/schema";
import { filaAMensajeFase } from "../mensajes";

/** Los mensajes de todos los hilos de Estructuración y Formulación del proyecto: Hugo cambia lo mismo desde cualquiera. */
export async function listarMensajesProyecto(proyectoId: string) {
  const filas = await db
    .select({ mensaje: mensajeParaChat })
    .from(mensajesFase)
    .innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId))
    .where(eq(hilos.proyectoId, proyectoId))
    .orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id));
  return filas.map((f) => filaAMensajeFase(f.mensaje));
}
