import type { EstadoProyecto } from "@/db/schema";
import type { ActividadHugo } from "./actividad-hugo";

export type FiltroMetrica = "revision" | "activos" | "radicados" | "decididos";

type ProyectoMedible = { estado: EstadoProyecto; actividadHugo: Pick<ActividadHugo, "estado"> | null };

const CERRADOS: readonly EstadoProyecto[] = ["aprobado", "rechazado"];
const RADICADOS: readonly EstadoProyecto[] = ["radicado", ...CERRADOS];

/** Decide qué cuenta en cada cifra y qué proyectos deja ver su filtro: así ambos coinciden siempre. */
export function coincideFiltroMetrica({ estado, actividadHugo }: ProyectoMedible, filtro: FiltroMetrica): boolean {
  switch (filtro) {
    case "revision":
      // La evaluación espera en el estado del proyecto. La idea y el documento técnico, en la actividad de Hugo.
      return estado === "en_revision" || actividadHugo?.estado === "por_revisar";
    case "activos":
      return !CERRADOS.includes(estado);
    case "radicados":
      return RADICADOS.includes(estado);
    case "decididos":
      return CERRADOS.includes(estado);
  }
}
