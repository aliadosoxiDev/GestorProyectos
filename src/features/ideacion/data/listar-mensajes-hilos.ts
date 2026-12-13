import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesHilo } from "@/db/schema";
import { filaAMensaje } from "@/features/conversaciones/mensajes-hilo";

/** Los mensajes de todos los hilos de ideación del proyecto, del más antiguo al más reciente. */
export async function listarMensajesHilos(proyectoId: string) {
  const filas = await db
    .select({ mensaje: mensajesHilo })
    .from(mensajesHilo)
    .innerJoin(hilos, eq(hilos.id, mensajesHilo.hiloId))
    .where(and(eq(hilos.proyectoId, proyectoId), eq(hilos.fase, "ideacion")))
    .orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id));
  return filas.map((f) => filaAMensaje(f.mensaje));
}
