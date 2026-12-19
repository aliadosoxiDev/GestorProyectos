import "server-only";
import { asc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { catalogoIndicadoresDnp, catalogoProductosDnp } from "@/db/schema";
import type { ProductoDnp } from "../domain/coherencia";

/**
 * Los productos del catálogo del DNP con esos códigos, con sus indicadores.
 * Un código que no está en el mapa no existe en el catálogo. Trae también los
 * que ya no están vigentes, para decirlo.
 */
export async function obtenerProductosDnp(codigos: string[]): Promise<Map<string, ProductoDnp>> {
  if (codigos.length === 0) return new Map();
  const [productos, indicadores] = await Promise.all([
    db
      .select({ codigo: catalogoProductosDnp.codigo, nombre: catalogoProductosDnp.nombre, vigente: catalogoProductosDnp.vigente })
      .from(catalogoProductosDnp)
      .where(inArray(catalogoProductosDnp.codigo, codigos)),
    db
      .select({
        productoCodigo: catalogoIndicadoresDnp.productoCodigo,
        codigo: catalogoIndicadoresDnp.codigo,
        nombre: catalogoIndicadoresDnp.nombre,
        principal: catalogoIndicadoresDnp.principal,
      })
      .from(catalogoIndicadoresDnp)
      .where(inArray(catalogoIndicadoresDnp.productoCodigo, codigos))
      .orderBy(asc(catalogoIndicadoresDnp.codigo)),
  ]);
  return new Map(
    productos.map((p) => [
      p.codigo,
      {
        ...p,
        indicadores: indicadores
          .filter((i) => i.productoCodigo === p.codigo)
          .map((i) => ({ codigo: i.codigo, nombre: i.nombre, principal: i.principal })),
      },
    ]),
  );
}
