import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { catalogoIndicadoresDnp, catalogoProductosDnp } from "@/db/schema";
import type { ProductoBuscable } from "../domain/buscar-producto-dnp";

/** Los productos vigentes del catálogo del DNP con sus indicadores vigentes, para buscar entre ellos. */
export async function listarCatalogoDnp(): Promise<ProductoBuscable[]> {
  const [productos, indicadores] = await Promise.all([
    db
      .select({
        codigo: catalogoProductosDnp.codigo,
        nombre: catalogoProductosDnp.nombre,
        descripcion: catalogoProductosDnp.descripcion,
        programa: catalogoProductosDnp.programaNombre,
        medidoA: catalogoProductosDnp.medidoA,
        sector: catalogoProductosDnp.sectorNombre,
        territorial: catalogoProductosDnp.territorial,
      })
      .from(catalogoProductosDnp)
      .where(eq(catalogoProductosDnp.vigente, true))
      .orderBy(asc(catalogoProductosDnp.codigo)),
    db
      .select({
        productoCodigo: catalogoIndicadoresDnp.productoCodigo,
        codigo: catalogoIndicadoresDnp.codigo,
        nombre: catalogoIndicadoresDnp.nombre,
        principal: catalogoIndicadoresDnp.principal,
      })
      .from(catalogoIndicadoresDnp)
      .where(eq(catalogoIndicadoresDnp.vigente, true))
      .orderBy(asc(catalogoIndicadoresDnp.codigo)),
  ]);
  const porProducto = Map.groupBy(indicadores, (i) => i.productoCodigo);
  return productos.map((p) => ({
    ...p,
    indicadores: (porProducto.get(p.codigo) ?? []).map(({ codigo, nombre, principal }) => ({ codigo, nombre, principal })),
  }));
}
