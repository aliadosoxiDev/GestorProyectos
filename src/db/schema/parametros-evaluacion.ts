import { date, doublePrecision, pgTable, text } from "drizzle-orm/pg-core";
import { timestamps } from "./columnas";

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
  /**
   * Razón precio cuenta estándar: convierte precios de mercado en precios
   * cuenta. Se aplica a todo el flujo, porque el presupuesto no clasifica las
   * partidas por tipo de insumo (mano de obra, bienes importados...).
   */
  rpcEstandar: doublePrecision("rpc_estandar").notNull(),
  /** La norma, la circular o el documento del DNP de donde salen. */
  fuente: text("fuente").notNull(),
  vigenteDesde: date("vigente_desde").notNull(),
  /** Null mientras sigan vigentes. */
  vigenteHasta: date("vigente_hasta"),
  ...timestamps,
}).enableRLS();

export type ParametrosEvaluacion = typeof parametrosEvaluacion.$inferSelect;
