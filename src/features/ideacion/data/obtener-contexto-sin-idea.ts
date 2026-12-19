import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { mensajesHilo, proyectos } from "@/db/schema";
import { filaAMensaje } from "@/features/ideacion/mensajes-hilo";

/**
 * Lo que Hugo necesita para contestar en un hilo de Ideación antes de que haya
 * una idea: el proyecto, el expediente con el texto que tenga guardado y lo que
 * se habló en el hilo. Null si el proyecto no existe.
 */
export async function obtenerContextoSinIdea(proyectoId: string, hiloId: string) {
  const [proyecto, documentos, filas] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    expedienteConMetadatos(proyectoId),
    db.select().from(mensajesHilo).where(eq(mensajesHilo.hiloId, hiloId)).orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id)),
  ]);
  if (!proyecto) return null;
  return { proyecto, documentos, mensajes: filas.map(filaAMensaje) };
}
