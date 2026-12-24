import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { memoriaProyecto } from "@/db/schema";
import type { Memoria } from "../schemas";

/**
 * Una edición del equipo y un resumen en curso nunca se pisan. Con `descartarFallo`
 * se borra el aviso de que un turno no entró: solo lo hace el equipo, porque que el
 * turno siguiente sí entre no recupera el que se perdió.
 */
export async function guardarMemoria({ proyectoId, revision, instrucciones, resumen }: Memoria, { descartarFallo = false } = {}) {
  const datos = { instrucciones, resumen, revision: revision + 1, ...(descartarFallo && { falloEn: null }) };
  const [guardada] = revision === 0
    ? await db.insert(memoriaProyecto).values({ proyectoId, ...datos }).onConflictDoNothing().returning()
    : await db.update(memoriaProyecto).set(datos)
        .where(and(eq(memoriaProyecto.proyectoId, proyectoId), eq(memoriaProyecto.revision, revision))).returning();
  return guardada ?? null;
}
