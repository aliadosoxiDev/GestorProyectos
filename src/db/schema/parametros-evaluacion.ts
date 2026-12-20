import { boolean, date, doublePrecision, jsonb, pgTable, text } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";

export type EntradaRpc = { fila: number; nombre: string; rpc: number };
type HojaRpc<T = EntradaRpc> = { hoja: string; registros: T[] };
export type CatalogosRpc = {
  archivo: string;
  sha256: string;
  insumos: HojaRpc;
  ingresosYBeneficios: HojaRpc;
  depreciacion: HojaRpc<EntradaRpc & { vidaUtilAnios: number }>;
};

/**
 * Los parámetros del DNP con que se calcula la evaluación económica de la MGA:
 * la tasa social de descuento y la razón precio cuenta. Se cargan desde
 * `contenido/parametros-evaluacion.json` con `pnpm db:seed`, siempre con la
 * norma o el documento de donde salen, nunca de memoria.
 *
 * Una fila no se cambia después de cargada: un modelo la nombra por su código
 * y la foto del modelo dice con cuáles se calculó. Cuando el DNP publica
 * otros, se carga una fila nueva con su vigencia.
 */
export const parametrosEvaluacion = pgTable("parametros_evaluacion", {
  /** Lo pone quien los carga, p. ej. "dnp-2025". */
  codigo: text("codigo").primaryKey(),
  nombre: text("nombre").notNull(),
  /** Tasa social de descuento, en fracción (0,09 es 9 %). */
  tasaDescuento: doublePrecision("tasa_descuento").notNull(),
  /** Solo para reproducir evaluaciones anteriores de factor único. */
  rpcEstandar: doublePrecision("rpc_estandar"),
  catalogos: jsonb("catalogos").$type<CatalogosRpc>(),
  piloto: boolean("piloto").notNull().default(false),
  /** La norma, la circular o el documento del DNP de donde salen. */
  fuente: text("fuente").notNull(),
  vigenteDesde: date("vigente_desde").notNull(),
  /** Null mientras sigan vigentes. */
  vigenteHasta: date("vigente_hasta"),
  ...timestamps,
}).enableRLS();

export type ParametrosEvaluacion = typeof parametrosEvaluacion.$inferSelect;
