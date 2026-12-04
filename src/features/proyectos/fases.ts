import type { FaseProyecto, LineaInversion, TipoIntervencion } from "@/db/schema";

/** Nombre y alcance de cada fase, para elegirla al crear el proyecto. */
export const FASES_PROYECTO: Record<FaseProyecto, { nombre: string; descripcion: string }> = {
  prefactibilidad: {
    nombre: "Prefactibilidad",
    descripcion: "Se pide aprobar el presupuesto de estudios y diseños para estructurar el proyecto",
  },
  factibilidad: {
    nombre: "Factibilidad",
    descripcion: "El proyecto ya está estructurado y se presenta para viabilidad",
  },
};

/** Las fases en el orden en que se ofrecen. */
export const FASES = Object.keys(FASES_PROYECTO) as [FaseProyecto, ...FaseProyecto[]];

/**
 * Aviso cuando la fase elegida no corresponde al proyecto según el Anexo 1.
 *
 * En educación, el Anexo 1 dice que los proyectos de dotación (mobiliario,
 * material pedagógico, equipos TIC) "no se presentan en fase de prefactibilidad
 * y no requieren costos de estructuración", en Fiducia y en Convenio. El MEN
 * puede pedir costos de diagnóstico en casos puntuales, por eso se avisa y no
 * se bloquea. Las demás líneas no traen esa regla.
 */
export function avisoFase(datos: { fase: FaseProyecto | ""; lineaInversion: LineaInversion | ""; tipoIntervencion: TipoIntervencion | "" }): string | null {
  if (datos.fase === "prefactibilidad" && datos.lineaInversion === "educacion" && datos.tipoIntervencion === "dotacion") {
    return "Según el Anexo 1, los proyectos de dotación en educación no se presentan en prefactibilidad. Van directo a factibilidad, salvo que el Ministerio de Educación pida costos de diagnóstico.";
  }
  return null;
}
