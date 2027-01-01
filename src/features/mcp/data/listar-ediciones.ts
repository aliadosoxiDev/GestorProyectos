import "server-only";
import { asc, eq, sql, and } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, type EdicionFase } from "@/db/schema";
import { esNotaExterna } from "@/features/agentes/domain/nota-externa";

export type EdicionDelProyecto = { deClaude: boolean; edicion: EdicionFase[]; deshecha: boolean };

/** Lo que Hugo y Claude cambiaron en su sitio en un proyecto, del primero al último. */
export async function listarEdiciones(proyectoId: string): Promise<EdicionDelProyecto[]> {
  const filas = await db
    .select({ de: mensajesFase.de, texto: mensajesFase.texto, datos: mensajesFase.datos })
    .from(mensajesFase)
    .innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId))
    .where(and(eq(hilos.proyectoId, proyectoId), sql`${mensajesFase.datos} ? 'edicion'`))
    .orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id));
  return filas.flatMap((f) => (f.datos.edicion?.length ? [{ deClaude: esNotaExterna(f), edicion: f.datos.edicion, deshecha: !!f.datos.deshecha }] : []));
}
