import type { EstadoEvaluacion } from "@/db/schema";

/** Estados en los que el agente todavía está trabajando. */
const EN_PROCESO: ReadonlySet<EstadoEvaluacion> = new Set(["pendiente", "en_curso"]);

export const evaluacionEnProceso = (estado: EstadoEvaluacion) => EN_PROCESO.has(estado);

