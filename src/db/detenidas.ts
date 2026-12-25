import "server-only";
import { sql, type AnyColumn } from "drizzle-orm";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";

/**
 * Primer criterio de orden para buscar la última corrida: las que detuvo el
 * equipo van al final. No dejaron resultado, así que vale la anterior. Solo
 * sale una detenida si no hay otra.
 */
export const detenidasAlFinal = (t: { estado: AnyColumn; error: AnyColumn }) =>
  sql`(${t.estado} = 'fallida' and ${t.error} is not distinct from ${DETENIDO_POR_EL_EQUIPO})`;
