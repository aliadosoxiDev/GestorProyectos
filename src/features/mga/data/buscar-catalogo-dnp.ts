import "server-only";
import { and, asc, eq, ilike, like, or } from "drizzle-orm";
import { db } from "@/db";
import { catalogoProductosDnp } from "@/db/schema";

/** Cuántos productos devuelve una búsqueda. */
const MAX_RESULTADOS = 12;

/**
 * Productos vigentes del catálogo del DNP cuyo código empieza por `texto` o
 * cuyo nombre lo contiene, para elegir el código de un producto del modelo.
 */
export async function buscarCatalogoDnp(texto: string) {
  const buscado = texto.trim();
  if (buscado.length < 2) return [];
  const escapado = buscado.replace(/[\\%_]/g, "\\$&");
  return db
    .select({ codigo: catalogoProductosDnp.codigo, nombre: catalogoProductosDnp.nombre, medidoA: catalogoProductosDnp.medidoA, sector: catalogoProductosDnp.sectorNombre })
    .from(catalogoProductosDnp)
    .where(and(eq(catalogoProductosDnp.vigente, true), or(like(catalogoProductosDnp.codigo, `${escapado}%`), ilike(catalogoProductosDnp.nombre, `%${escapado}%`))))
    .orderBy(asc(catalogoProductosDnp.codigo))
    .limit(MAX_RESULTADOS);
}
