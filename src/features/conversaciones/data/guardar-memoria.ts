import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { memoriaProyecto } from "@/db/schema";
import type { Memoria } from "../schemas";

/** Una edición del equipo y un resumen en curso nunca se pisan. */
export async function guardarMemoria({ proyectoId, revision, instrucciones, resumen }: Memoria) {
  const datos = { instrucciones, resumen, revision: revision + 1 };
  const [guardada] = revision === 0
    ? await db.insert(memoriaProyecto).values({ proyectoId, ...datos }).onConflictDoNothing().returning()
    : await db.update(memoriaProyecto).set(datos)
        .where(and(eq(memoriaProyecto.proyectoId, proyectoId), eq(memoriaProyecto.revision, revision))).returning();
  return guardada ?? null;
}
