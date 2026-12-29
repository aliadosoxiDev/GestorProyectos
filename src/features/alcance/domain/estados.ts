import type { EstadoProyecto } from "@/db/schema";

const CERRADOS: ReadonlySet<EstadoProyecto> = new Set(["listo", "radicado", "aprobado", "rechazado"]);

/** Desde que se declara listo, lo que se radica no cambia. */
export const alcanceCerrado = (estado: EstadoProyecto) => CERRADOS.has(estado);

export const MOTIVO_CERRADO = "El proyecto ya se declaró listo para radicar: su alcance no cambia.";
