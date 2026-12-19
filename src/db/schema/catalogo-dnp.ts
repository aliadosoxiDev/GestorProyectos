import { boolean, foreignKey, index, pgTable, text } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";

/**
 * Catálogo de productos de la MGA que publica el DNP. Se carga desde
 * `contenido/catalogo-dnp.json` (`pnpm catalogo-dnp:actualizar` y `pnpm db:seed`).
 * `version` es la fecha de descarga del catálogo. Al cargar una versión nueva,
 * lo que ya no viene queda con `vigente` en false y no se borra: un modelo
 * pudo haberlo usado y las fotos guardan con qué versión se armó.
 */
export const catalogoProductosDnp = pgTable(
  "catalogo_productos_dnp",
  {
    /** Siete dígitos: sector (2), programa (2) y producto (3). */
    codigo: text("codigo").primaryKey(),
    sector: text("sector").notNull(),
    sectorNombre: text("sector_nombre").notNull(),
    programa: text("programa").notNull(),
    programaNombre: text("programa_nombre").notNull(),
    nombre: text("nombre").notNull(),
    descripcion: text("descripcion").notNull(),
    /** Cómo se mide el producto, p. ej. "Número de sedes". */
    medidoA: text("medido_a").notNull(),
    nacional: boolean("nacional").notNull(),
    territorial: boolean("territorial").notNull(),
    /** Tipologías de la MGA donde está activo: general, D y E en el SUIFP, A, B y C en la PIIP. */
    tipologias: text("tipologias").array().notNull(),
    version: text("version").notNull(),
    vigente: boolean("vigente").notNull().default(true),
    ...timestamps,
  },
  (t) => [index("catalogo_productos_dnp_programa_idx").on(t.programa)],
).enableRLS();

/** Indicadores de producto del catálogo del DNP. Cada producto tiene uno principal. */
export const catalogoIndicadoresDnp = pgTable(
  "catalogo_indicadores_dnp",
  {
    /** Nueve dígitos: el código del producto y dos del indicador. */
    codigo: text("codigo").primaryKey(),
    productoCodigo: text("producto_codigo").notNull(),
    nombre: text("nombre").notNull(),
    unidad: text("unidad").notNull(),
    principal: boolean("principal").notNull(),
    version: text("version").notNull(),
    vigente: boolean("vigente").notNull().default(true),
    ...timestamps,
  },
  (t) => [
    index("catalogo_indicadores_dnp_producto_idx").on(t.productoCodigo),
    // Con nombre propio: el que arma drizzle pasa de los 63 caracteres de Postgres y se recorta.
    foreignKey({ name: "catalogo_indicadores_dnp_producto_fk", columns: [t.productoCodigo], foreignColumns: [catalogoProductosDnp.codigo] }),
  ],
).enableRLS();

export type ProductoCatalogoDnp = typeof catalogoProductosDnp.$inferSelect;
export type IndicadorCatalogoDnp = typeof catalogoIndicadoresDnp.$inferSelect;
