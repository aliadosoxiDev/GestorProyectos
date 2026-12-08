import type { FormatoLlenado } from "@/db/schema";

/** Más que esto sin avanzar es un llenado que se cayó (p. ej. Inngest no estaba corriendo): se puede volver a lanzar. */
const VIGENCIA_MS = 20 * 60_000;

/** Si Hugo sigue llenando alguno de los formatos. */
export function formatosEnProceso(formatos: Pick<FormatoLlenado, "estado" | "updatedAt">[], ahora = Date.now()) {
  return formatos.some((f) => (f.estado === "pendiente" || f.estado === "llenando") && ahora - f.updatedAt.getTime() < VIGENCIA_MS);
}
