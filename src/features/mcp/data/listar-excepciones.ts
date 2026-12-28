import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { excepcionesRadicacion } from "@/db/schema";

/** Las excepciones a requisitos del proyecto, también las que se retiraron. */
export async function listarExcepciones(proyectoId: string) {
  return db
    .select({
      codigo: excepcionesRadicacion.codigo,
      motivo: excepcionesRadicacion.motivo,
      registradaEn: excepcionesRadicacion.registradaEn,
      retiradaEn: excepcionesRadicacion.retiradaEn,
    })
    .from(excepcionesRadicacion)
    .where(eq(excepcionesRadicacion.proyectoId, proyectoId))
    .orderBy(asc(excepcionesRadicacion.registradaEn));
}
