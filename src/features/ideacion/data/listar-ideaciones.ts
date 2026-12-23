import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";

/**
 * Las ideaciones del proyecto de la más antigua a la más reciente, para el
 * hilo del agente. Sin el informe de la investigación, los cálculos ni la
 * ficha que revisó el validador, que son largos y el hilo no muestra.
 */
export async function listarIdeaciones(proyectoId: string) {
  return db.query.ideaciones.findMany({
    where: eq(ideaciones.proyectoId, proyectoId),
    orderBy: [asc(ideaciones.createdAt)],
    columns: { investigacion: false, perfilValidado: false, calculos: false },
  });
}
