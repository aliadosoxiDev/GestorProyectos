import type { ObservacionFormulacion } from "@/db/schema";
import { revisarElegibilidad, type ProyectoElegibilidad } from "@/features/elegibilidad/domain/elegibilidad";

/**
 * La elegibilidad del proyecto como observaciones del documento técnico. La
 * decide el código con la ficha, no el validador: una línea que el régimen no
 * admite o un municipio de otro departamento es una observación alta, y lo
 * que el código no puede decidir solo (la afectación por el sismo, el Anexo 3)
 * es baja, para que el documento lo sustente.
 */
export function revisarElegibilidadDocumento(proyecto: ProyectoElegibilidad): ObservacionFormulacion[] {
  return revisarElegibilidad(proyecto).reglas.flatMap((r): ObservacionFormulacion[] => {
    switch (r.veredicto) {
      case "cumple":
      case "sin_datos":
        return [];
      case "no_cumple":
        return [{ capitulo: "general", severidad: "alta", detalle: `${r.detalle} (${r.fuente}).`, sugerencia: "Corregir la ficha del proyecto o cambiar de régimen antes de radicar." }];
      case "por_confirmar":
        return [{ capitulo: "general", severidad: "baja", detalle: r.detalle, sugerencia: `Sustentarlo en el documento con el soporte que pide ${r.fuente}.` }];
    }
  });
}
