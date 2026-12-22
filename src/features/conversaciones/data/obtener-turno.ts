import "server-only";
import { and, eq, or } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, mensajesHilo } from "@/db/schema";
import { tituloVisible } from "@/features/conversaciones/hilos";

export async function obtenerTurno(proyectoId: string, hiloId: string, mensajeId: string) {
  const [hilo] = await db.select().from(hilos).where(and(eq(hilos.id, hiloId), eq(hilos.proyectoId, proyectoId)));
  if (!hilo) return null;
  const tabla = hilo.fase === "ideacion" ? mensajesHilo : mensajesFase;
  const filas = await db.select({ de: tabla.de, texto: tabla.texto, fecha: tabla.createdAt })
    .from(tabla).where(and(eq(tabla.hiloId, hiloId), or(eq(tabla.id, mensajeId), eq(tabla.respondeA, mensajeId))));
  const pregunta = filas.find((f) => f.de === "equipo");
  const respuesta = filas.find((f) => f.de === "hugo");
  if (!pregunta || !respuesta) return null;
  return { fase: hilo.fase, titulo: tituloVisible(hilo), fecha: pregunta.fecha, equipo: pregunta.texto.slice(0, 8000), hugo: respuesta.texto.slice(0, 8000) };
}
