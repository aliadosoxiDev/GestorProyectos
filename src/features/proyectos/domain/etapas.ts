import type { EstadoProyecto } from "@/db/schema";

export type IdEtapa = "ideacion" | "estructuracion" | "formulacion";

export type Etapa = {
  id: IdEtapa;
  titulo: string;
  /** Qué se trabaja en la etapa, para la línea de avance. */
  descripcion: string;
  /** Estados del proyecto que caen en la etapa. */
  estados: readonly EstadoProyecto[];
};

/**
 * Etapas del proyecto. Deciden con qué hilos habla el equipo y se ven como
 * línea de avance: lo que se trabaja está en las carpetas (`escritorio.ts`).
 * Lo que pasa después de formular (listo, radicado, aprobado, rechazado) sigue
 * en formulación.
 */
export const ETAPAS: readonly Etapa[] = [
  {
    id: "ideacion",
    titulo: "Ideación",
    descripcion: "Ficha completa y expediente",
    estados: ["ideacion"],
  },
  {
    id: "estructuracion",
    titulo: "Estructuración",
    descripcion: "Requisitos y revisión humana",
    estados: ["expediente", "en_evaluacion", "en_revision"],
  },
  {
    id: "formulacion",
    titulo: "Formulación",
    descripcion: "Documento técnico",
    estados: ["en_formulacion", "listo", "radicado", "aprobado", "rechazado"],
  },
];

/** Etapa en que va un proyecto según su estado. */
export const etapaDe = (estado: EstadoProyecto): Etapa => ETAPAS.find((e) => e.estados.includes(estado)) ?? ETAPAS[0];

/** Si el proyecto ya llegó a una etapa o la pasó. */
export const etapaAlcanzada = (etapa: IdEtapa, estado: EstadoProyecto) =>
  ETAPAS.findIndex((e) => e.id === etapa) <= ETAPAS.indexOf(etapaDe(estado));
