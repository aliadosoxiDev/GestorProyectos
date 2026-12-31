import type { EstadoProyecto } from "@/db/schema";

const DECIDIDOS: readonly EstadoProyecto[] = ["aprobado", "rechazado"];

/** Cuántos proyectos se han radicado en total y cómo les ha ido a los que ya tienen decisión. */
export function cifrasDeCartera(proyectos: readonly { estado: EstadoProyecto }[]) {
  const decididos = proyectos.filter((p) => DECIDIDOS.includes(p.estado)).length;
  const aprobados = proyectos.filter((p) => p.estado === "aprobado").length;
  return {
    radicados: decididos + proyectos.filter((p) => p.estado === "radicado").length,
    decididos,
    aprobados,
    /** Null mientras ninguno tenga decisión: un 0 % diría algo que no ha pasado. */
    aprobacion: decididos > 0 ? Math.round((100 * aprobados) / decididos) : null,
  };
}
