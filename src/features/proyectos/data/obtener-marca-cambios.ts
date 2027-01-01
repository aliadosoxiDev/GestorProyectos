import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { modelosMga, presupuestos, cambiosAlcance, certificados, hilos, ideaciones, planesCertificados, proyectos } from "@/db/schema";

/**
 * Una marca corta que cambia cuando entra al proyecto algo que se puede hacer
 * desde Claude: un chat o un mensaje, una ideación, la propuesta de
 * certificados, uno de sus documentos o un cambio de alcance. La pantalla
 * abierta la compara para saber si está al día sin repetir todas sus consultas.
 * Cuenta las filas para notar también las borradas. De la ideación mira el
 * estado y no la fecha, que cambia con cada paso de la corrida.
 */
export async function obtenerMarcaCambios(proyectoId: string): Promise<string | null> {
  const [fila] = await db
    .select({
      marca: sql<string>`concat_ws('|',
        (select concat(count(*), '/', max(${hilos.updatedAt})) from ${hilos} where ${hilos.proyectoId} = ${proyectoId}),
        (select concat(count(*), '/', (array_agg(${ideaciones.estado} order by ${ideaciones.createdAt} desc))[1]) from ${ideaciones} where ${ideaciones.proyectoId} = ${proyectoId}),
        (select concat(count(*), '/', max(${planesCertificados.updatedAt})) from ${planesCertificados} where ${planesCertificados.proyectoId} = ${proyectoId}),
        (select concat(count(*), '/', max(${certificados.updatedAt})) from ${certificados} where ${certificados.proyectoId} = ${proyectoId}),
        (select max(${presupuestos.version}) from ${presupuestos} where ${presupuestos.proyectoId} = ${proyectoId}),
        (select max(${modelosMga.version}) from ${modelosMga} where ${modelosMga.proyectoId} = ${proyectoId}),
        (select concat(count(*), '/', max(${cambiosAlcance.updatedAt})) from ${cambiosAlcance} where ${cambiosAlcance.proyectoId} = ${proyectoId})
      )`,
    })
    .from(proyectos)
    .where(eq(proyectos.id, proyectoId));
  return fila?.marca ?? null;
}
