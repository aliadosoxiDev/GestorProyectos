import "server-only";
import { and, eq, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, mensajesHilo, type FaseHilo } from "@/db/schema";
import { tituloVisible } from "@/features/conversaciones/hilos";
import { formatoFechaHoraCorta } from "@/lib/formato";
import { etapaDeMensajeFase } from "./etapa-mensaje";

/**
 * Una pregunta del equipo y la respuesta de Hugo. Se busca en las dos tablas:
 * un hilo que empezó en Ideación sigue en las otras etapas.
 */
export async function obtenerTurno(proyectoId: string, hiloId: string, mensajeId: string) {
  const [hilo] = await db.select().from(hilos).where(and(eq(hilos.id, hiloId), eq(hilos.proyectoId, proyectoId)));
  if (!hilo) return null;
  const buscar = (tabla: typeof mensajesFase | typeof mensajesHilo) =>
    db.select({ de: tabla.de, texto: tabla.texto, fecha: tabla.createdAt, fase: tabla === mensajesFase ? etapaDeMensajeFase : sql<FaseHilo>`'ideacion'` })
      .from(tabla).innerJoin(hilos, eq(hilos.id, tabla.hiloId))
      .where(and(eq(tabla.hiloId, hiloId), or(eq(tabla.id, mensajeId), eq(tabla.respondeA, mensajeId))));
  const filas = (await Promise.all([buscar(mensajesHilo), buscar(mensajesFase)])).flat();
  const pregunta = filas.find((f) => f.de === "equipo");
  const respuesta = filas.find((f) => f.de === "hugo");
  if (!pregunta || !respuesta) return null;
  return { fase: pregunta.fase, titulo: tituloVisible(hilo), fecha: `${formatoFechaHoraCorta(pregunta.fecha)} (hora de Colombia)`, equipo: pregunta.texto.slice(0, 8000), hugo: respuesta.texto.slice(0, 8000) };
}
