import type { EstadoIdeacion } from "@/db/schema";

/** Estados en que los agentes todavía trabajan, o esperan al equipo para seguir. */
const EN_PROCESO: ReadonlySet<EstadoIdeacion> = new Set(["pendiente", "investigando", "esperando_respuestas", "ideando", "validando"]);

export const ideacionEnProceso = (estado: EstadoIdeacion) => EN_PROCESO.has(estado);

/** Qué se ve mientras los agentes trabajan. */
export const PASOS_EN_PROCESO: Record<"pendiente" | "investigando" | "ideando" | "validando", string> = {
  pendiente: "En cola",
  investigando: "Hugo investiga el territorio en internet",
  ideando: "Hugo arma el perfil de la idea",
  validando: "El validador revisa la idea",
};
