import type { ClasificacionSugerida } from "@/db/schema";
import type { DatosAsistente } from "@/features/proyectos/components/asistente/formulario";
import { TIPOLOGIAS, type Tipologia } from "@/features/proyectos/tipologias";

/**
 * Completa los datos del asistente con la clasificación que propuso la idea
 * aprobada. Solo llena lo vacío: lo que ya eligió una persona se respeta. La
 * tipología entra solo si es de la línea que queda elegida.
 */
export function completarConIdea(
  datos: DatosAsistente,
  sugerida: ClasificacionSugerida,
): { datos: DatosAsistente; completados: (keyof DatosAsistente)[] } {
  const nuevos = { ...datos };
  const completados: (keyof DatosAsistente)[] = [];
  const llenar = <K extends "modalidad" | "fase" | "lineaInversion" | "tipoIntervencion" | "tipologia">(
    campo: K,
    valor: DatosAsistente[K] | null,
  ) => {
    if (nuevos[campo] || !valor) return;
    nuevos[campo] = valor;
    completados.push(campo);
  };

  llenar("modalidad", sugerida.modalidad);
  llenar("fase", sugerida.fase);
  llenar("lineaInversion", sugerida.lineaInversion);
  llenar("tipoIntervencion", sugerida.tipoIntervencion);
  const tipologia = sugerida.tipologia && sugerida.tipologia in TIPOLOGIAS ? (sugerida.tipologia as Tipologia) : null;
  if (tipologia && TIPOLOGIAS[tipologia].linea === nuevos.lineaInversion) llenar("tipologia", tipologia);

  return { datos: nuevos, completados };
}
