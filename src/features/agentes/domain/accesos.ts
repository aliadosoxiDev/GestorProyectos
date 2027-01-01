import type { AccionFase, EdicionFase, MensajeFase } from "@/db/schema";
import type { UbicacionEscritorio } from "@/features/proyectos/domain/escritorio";

/** Dónde se ve lo que lanzó o dejó hecho cada acción. */
const DE_ACCION: Record<AccionFase, UbicacionEscritorio> = {
  idear: { carpeta: "idea", pieza: "ficha" },
  aprobar_idea: { carpeta: "idea", pieza: "formatos" },
  evaluar: { carpeta: "evaluacion", pieza: "requisitos" },
  armar_presupuesto: { carpeta: "presupuesto" },
  preparar_certificados: { carpeta: "certificados" },
  redactar: { carpeta: "documento" },
  aprobar_evaluacion: { carpeta: "evaluacion", pieza: "revision" },
  aprobar_documento: { carpeta: "documento" },
  declarar_listo: { carpeta: "radicacion", pieza: "controles" },
};

/** Dónde se ve cada cambio que Hugo hace en su sitio. */
const DE_EDICION: Record<EdicionFase["tipo"], UbicacionEscritorio> = {
  capitulo: { carpeta: "documento" },
  requisito: { carpeta: "evaluacion", pieza: "requisitos" },
  armado: { carpeta: "presupuesto" },
  presupuesto: { carpeta: "presupuesto" },
  modelo: { carpeta: "mga" },
  idea: { carpeta: "idea", pieza: "ficha" },
};

/**
 * A qué lugares del escritorio lleva una respuesta de Hugo: lo que cambió y lo
 * que quedó lanzado, sin repetir. Sale de lo que guardó el código, no de lo
 * que escribió el modelo. Lo deshecho, lo que falló y lo que nadie ha
 * confirmado no llevan a ninguna parte.
 */
export function accesosDelMensaje({ accion, edicion, deshecha, validacion }: Pick<MensajeFase, "accion" | "edicion" | "deshecha" | "validacion">): UbicacionEscritorio[] {
  const lugares = [
    ...(deshecha ? [] : (edicion ?? []).map((e) => DE_EDICION[e.tipo])),
    ...(validacion ? [DE_EDICION.idea] : []),
    ...(accion?.lanzada === true ? [DE_ACCION[accion.tipo]] : []),
  ];
  return lugares.filter((l, i) => lugares.findIndex((o) => o.carpeta === l.carpeta && o.pieza === l.pieza) === i);
}
