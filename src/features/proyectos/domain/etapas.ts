import type { EstadoProyecto } from "@/db/schema";
import { tituloDe } from "./estados";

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

/** Lo que el estado agrega a la etapa, p. ej. "Revisión humana". `null` si la línea de avance ya lo dice todo. */
export const estadoDentroDeEtapa = (estado: EstadoProyecto): string | null =>
  tituloDe(estado) === etapaDe(estado).titulo ? null : tituloDe(estado);

/** Si el proyecto ya llegó a una etapa o la pasó. */
export const etapaAlcanzada = (etapa: IdEtapa, estado: EstadoProyecto) =>
  ETAPAS.findIndex((e) => e.id === etapa) <= ETAPAS.indexOf(etapaDe(estado));
