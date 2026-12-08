import type { EstadoFormulacion } from "@/db/schema";

/** Estados en que los agentes todavía trabajan. */
const EN_PROCESO: ReadonlySet<EstadoFormulacion> = new Set(["pendiente", "redactando", "validando", "compilando"]);

export const formulacionEnProceso = (estado: EstadoFormulacion) => EN_PROCESO.has(estado);

export const PASOS_FORMULACION = ["redactando", "validando", "compilando"] as const;

/** Qué se ve mientras los agentes trabajan. */
export const PASOS_EN_PROCESO: Record<(typeof PASOS_FORMULACION)[number], string> = {
  redactando: "Hugo redacta el documento técnico por capítulos",
  validando: "El validador revisa el documento",
  compilando: "Se arma el PDF",
};
