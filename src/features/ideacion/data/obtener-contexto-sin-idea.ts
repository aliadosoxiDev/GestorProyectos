import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { expedienteConMetadatos } from "@/db/expediente";
import { proyectos } from "@/db/schema";
import { listarHistorialHilo } from "./listar-historial-hilo";

/**
 * Lo que Hugo necesita para contestar en un hilo de Ideación antes de que haya
 * una idea: el proyecto, el expediente con el texto que tenga guardado y lo que
 * se habló en el hilo. Null si el proyecto no existe.
 */
export async function obtenerContextoSinIdea(proyectoId: string, hiloId: string) {
  const [proyecto, documentos, mensajes] = await Promise.all([
    db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }),
    expedienteConMetadatos(proyectoId),
    listarHistorialHilo(hiloId, null),
  ]);
  if (!proyecto) return null;
  return { proyecto, documentos, mensajes };
}
