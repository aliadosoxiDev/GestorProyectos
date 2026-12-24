import "server-only";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, ideaciones, mensajesFase, mensajesHilo } from "@/db/schema";
import { filaAMensaje } from "@/features/ideacion/mensajes-hilo";
import { filaAMensajeFase, mensajeIdeaAFase } from "../mensajes";

/**
 * Los mensajes de un hilo, del más antiguo al más reciente. Si el hilo empezó
 * en Ideación, trae también lo que se habló allá.
 */
export async function listarMensajesHiloFase(hiloId: string) {
  const [deFase, deIdea, [aprobada]] = await Promise.all([
    db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, hiloId)).orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id)),
    db.select().from(mensajesHilo).where(eq(mensajesHilo.hiloId, hiloId)).orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id)),
    db
      .select({ id: ideaciones.id })
      .from(ideaciones)
      .innerJoin(hilos, eq(hilos.proyectoId, ideaciones.proyectoId))
      .where(and(eq(hilos.id, hiloId), eq(ideaciones.estado, "aprobada")))
      .orderBy(desc(ideaciones.createdAt))
      .limit(1),
  ]);
  const mensajes = [...deIdea.map((f) => mensajeIdeaAFase(filaAMensaje(f), aprobada?.id ?? null)), ...deFase.map(filaAMensajeFase)];
  return mensajes.sort((a, b) => a.en.localeCompare(b.en));
}
