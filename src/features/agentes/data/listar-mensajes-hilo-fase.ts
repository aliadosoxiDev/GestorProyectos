import "server-only";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { mensajeParaChat } from "@/db/mensaje-para-chat";
import { hilos, ideaciones, mensajesFase, mensajesHilo } from "@/db/schema";
import { marcaDeVersion } from "@/features/ideacion/conversacion";
import { filaAMensaje } from "@/features/ideacion/mensajes-hilo";
import { filaAMensajeFase, mensajeIdeaAFase } from "../mensajes";

/**
 * Los mensajes de un hilo, del más antiguo al más reciente, como los relee
 * Hugo. Trae lo que se habló en Ideación, esté en la tabla de antes o en la
 * común, con una marca en lo que se escribió sobre una versión de la idea que
 * no es la vigente: la última en revisión o aprobada.
 */
export async function listarMensajesHiloFase(hiloId: string) {
  const [deFase, deIdea, versiones] = await Promise.all([
    db.select(mensajeParaChat).from(mensajesFase).where(eq(mensajesFase.hiloId, hiloId)).orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id)),
    db.select().from(mensajesHilo).where(eq(mensajesHilo.hiloId, hiloId)).orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id)),
    db
      .select({ id: ideaciones.id, nombre: sql<string | null>`${ideaciones.perfil} ->> 'nombre'`, estado: ideaciones.estado })
      .from(ideaciones)
      .innerJoin(hilos, eq(hilos.proyectoId, ideaciones.proyectoId))
      .where(and(eq(hilos.id, hiloId), inArray(ideaciones.estado, ["aprobada", "esperando_revision", "rechazada"])))
      .orderBy(desc(ideaciones.createdAt)),
  ]);
  const vigente = versiones.find((v) => v.estado !== "rechazada")?.id ?? null;
  const nombres = new Map(versiones.map((v) => [v.id, v.nombre]));
  const mensajes = [
    ...deIdea.map((f) => mensajeIdeaAFase(filaAMensaje(f), vigente, nombres)),
    ...deFase.map((f) => {
      const mensaje = filaAMensajeFase(f);
      return mensaje.etapa === "ideacion" && !mensaje.error ? { ...mensaje, texto: `${marcaDeVersion(f.ideacionId, vigente, nombres)}${mensaje.texto}` } : mensaje;
    }),
  ];
  return mensajes.sort((a, b) => a.en.localeCompare(b.en));
}
