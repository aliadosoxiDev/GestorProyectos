import type { EstadoProyecto } from "@/db/schema";

export type IdEtapa = "ideacion" | "estructuracion" | "formulacion";

export type Etapa = {
  id: IdEtapa;
  titulo: string;
  /** Qué se trabaja en la etapa, para la barra del detalle. */
  descripcion: string;
  /** Estados del proyecto que caen en la etapa. */
  estados: readonly EstadoProyecto[];
};

/**
 * Etapas del detalle del proyecto, cada una con su página y, más adelante, su
 * agente experto. Lo que pasa después de formular (listo, radicado, aprobado,
 * rechazado) se sigue viendo en formulación mientras no tenga página propia.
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

/** Una etapa posterior a la actual todavía no se puede abrir. */
export const etapaAlcanzada = (etapa: IdEtapa, estado: EstadoProyecto) =>
  ETAPAS.findIndex((e) => e.id === etapa) <= ETAPAS.indexOf(etapaDe(estado));

/** Ruta del detalle en una etapa. */
export const rutaEtapa = (proyectoId: string, etapa: IdEtapa) => `/proyectos/${proyectoId}/${etapa}`;

/** Ruta del detalle en la etapa en que va el proyecto. */
export const rutaProyecto = (proyecto: { id: string; estado: EstadoProyecto }) => rutaEtapa(proyecto.id, etapaDe(proyecto.estado).id);
