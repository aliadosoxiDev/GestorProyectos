import type { EstadoProyecto } from "@/db/schema/enums";

/**
 * Las etapas en que el equipo edita el modelo desde el panel: Estructuración y
 * Formulación. Antes no hay modelo (se arma al aprobar la idea) y después lo
 * que se declaró listo o se radicó no cambia.
 */
const EDITABLE_EN: ReadonlySet<EstadoProyecto> = new Set(["expediente", "en_evaluacion", "en_revision", "en_formulacion"]);

export function modeloEditableEn(estado: EstadoProyecto): boolean {
  return EDITABLE_EN.has(estado);
}
