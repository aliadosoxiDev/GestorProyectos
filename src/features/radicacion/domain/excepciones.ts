import type { EstadoProyecto } from "@/db/schema";

/**
 * Las excepciones internas se registran y se retiran mientras el gestor
 * trabaja el proyecto. Desde que se declara listo quedan fijas con la foto.
 */
export const excepcionEditableEn = (estado: EstadoProyecto) =>
  estado === "expediente" || estado === "en_evaluacion" || estado === "en_revision" || estado === "en_formulacion";
