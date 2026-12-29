import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados, hilos, planesCertificados, proyectos } from "@/db/schema";

/**
 * Una marca corta que cambia cuando entra al proyecto algo que se puede hacer
 * desde Claude: un chat o un mensaje, la propuesta de certificados o uno de sus
 * documentos. La pantalla abierta la compara para saber si está al día sin
 * repetir todas sus consultas. Cuenta las filas para notar también las borradas.
 */
export async function obtenerMarcaCambios(proyectoId: string): Promise<string | null> {
  const [fila] = await db
    .select({
      marca: sql<string>`concat_ws('|',
        (select concat(count(*), '/', max(${hilos.updatedAt})) from ${hilos} where ${hilos.proyectoId} = ${proyectoId}),
        (select concat(count(*), '/', max(${planesCertificados.updatedAt})) from ${planesCertificados} where ${planesCertificados.proyectoId} = ${proyectoId}),
        (select concat(count(*), '/', max(${certificados.updatedAt})) from ${certificados} where ${certificados.proyectoId} = ${proyectoId})
      )`,
    })
    .from(proyectos)
    .where(eq(proyectos.id, proyectoId));
  return fila?.marca ?? null;
}
