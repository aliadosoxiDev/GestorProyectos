import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesHilo } from "@/db/schema";
import { filaAMensaje } from "@/features/ideacion/mensajes-hilo";

/** Los mensajes escritos en Ideación en todos los hilos del proyecto, del más antiguo al más reciente. */
export async function listarMensajesHilos(proyectoId: string) {
  const filas = await db
    .select({ mensaje: mensajesHilo })
    .from(mensajesHilo)
    .innerJoin(hilos, eq(hilos.id, mensajesHilo.hiloId))
    .where(eq(hilos.proyectoId, proyectoId))
    .orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id));
  return filas.map((f) => filaAMensaje(f.mensaje));
}
