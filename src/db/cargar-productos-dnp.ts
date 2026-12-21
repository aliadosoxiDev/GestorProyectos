import { eq, sql } from "drizzle-orm";
import type { Db } from "./index";
import * as schema from "./schema";

type Catalogo = {
  version: string;
  productos: Omit<typeof schema.catalogoProductosDnp.$inferInsert, "version">[];
  indicadores: Omit<typeof schema.catalogoIndicadoresDnp.$inferInsert, "version">[];
};

export async function cargarProductosDnp(tx: Parameters<Parameters<Db["transaction"]>[0]>[0], { version, productos, indicadores }: Catalogo) {
  const LOTE = 1000;
  const actualizar = (columnas: string[]) =>
    Object.fromEntries(columnas.map((c) => [c, sql.raw(`excluded.${c.replace(/[A-Z]/g, (l) => `_${l.toLowerCase()}`)}`)]));

  // Marcar antes de reactivar también cubre correcciones con la misma fecha.
  await tx.update(schema.catalogoProductosDnp).set({ vigente: false }).where(eq(schema.catalogoProductosDnp.vigente, true));
  await tx.update(schema.catalogoIndicadoresDnp).set({ vigente: false }).where(eq(schema.catalogoIndicadoresDnp.vigente, true));
  for (let i = 0; i < productos.length; i += LOTE) {
    await tx
      .insert(schema.catalogoProductosDnp)
      .values(productos.slice(i, i + LOTE).map((p) => ({ ...p, version, vigente: true })))
      .onConflictDoUpdate({
        target: schema.catalogoProductosDnp.codigo,
        set: { ...actualizar(["sector", "sectorNombre", "programa", "programaNombre", "nombre", "descripcion", "medidoA", "nacional", "territorial", "tipologias", "version", "vigente"]), updatedAt: new Date() },
      });
  }
  for (let i = 0; i < indicadores.length; i += LOTE) {
    await tx
      .insert(schema.catalogoIndicadoresDnp)
      .values(indicadores.slice(i, i + LOTE).map((ind) => ({ ...ind, version, vigente: true })))
      .onConflictDoUpdate({
        target: schema.catalogoIndicadoresDnp.codigo,
        set: { ...actualizar(["productoCodigo", "nombre", "unidad", "principal", "version", "vigente"]), updatedAt: new Date() },
      });
  }
}
