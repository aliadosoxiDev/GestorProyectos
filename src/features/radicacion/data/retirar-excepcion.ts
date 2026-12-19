import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { excepcionesRadicacion } from "@/db/schema";

/** Retira una excepción vigente del proyecto. Queda registrada con quién la retiró. Devuelve false si no estaba vigente. */
export async function retirarExcepcion({ proyectoId, excepcionId, usuarioId }: { proyectoId: string; excepcionId: string; usuarioId: string }): Promise<boolean> {
  const filas = await db
    .update(excepcionesRadicacion)
    .set({ retiradaEn: new Date(), retiradaPor: usuarioId })
    .where(
      and(eq(excepcionesRadicacion.id, excepcionId), eq(excepcionesRadicacion.proyectoId, proyectoId), isNull(excepcionesRadicacion.retiradaEn)),
    )
    .returning({ id: excepcionesRadicacion.id });
  return filas.length > 0;
}
