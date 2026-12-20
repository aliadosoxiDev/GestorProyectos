import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { proyectos, type Modalidad } from "@/db/schema";

/** Evita sobrescribir una decisión tomada desde otra pestaña o al cambiar de etapa. */
export async function guardarModalidad(proyectoId: string, modalidad: Modalidad, anterior: Modalidad | null) {
  const [fila] = await db.update(proyectos)
    .set({ modalidad })
    .where(and(
      eq(proyectos.id, proyectoId),
      eq(proyectos.estado, "ideacion"),
      anterior ? eq(proyectos.modalidad, anterior) : isNull(proyectos.modalidad),
    ))
    .returning({ id: proyectos.id });
  return !!fila;
}
