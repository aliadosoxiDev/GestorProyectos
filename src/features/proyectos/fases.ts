import type { FaseProyecto } from "@/db/schema";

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
