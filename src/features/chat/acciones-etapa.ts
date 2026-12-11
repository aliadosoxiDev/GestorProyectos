import { z } from "zod";
import type { EstadoEvaluacion, EstadoFormulacion, EstadoIdeacion, EstadoProyecto } from "@/db/schema";

export const ACCIONES_ETAPA = [
  "idear",
  "ajustar_ideacion",
  "aprobar_ideacion",
  "llenar_formatos",
  "evaluar_expediente",
  "redactar_formulacion",
  "ajustar_formulacion",
] as const;

export type AccionEtapa = (typeof ACCIONES_ETAPA)[number];

export type EstadoEtapaChat = {
  estadoProyecto: EstadoProyecto;
  tieneDocumentos: boolean;
  estadoIdeacion: EstadoIdeacion | null;
  estadoEvaluacion: EstadoEvaluacion | null;
  estadoFormulacion: EstadoFormulacion | null;
};

export const propuestaAccionSchema = z.object({
  accion: z.enum(ACCIONES_ETAPA),
  titulo: z.string(),
  resumen: z.string(),
  indicaciones: z.string().nullable(),
  etiquetaBoton: z.string(),
  llevaIndicaciones: z.boolean(),
});

export type PropuestaAccionEtapa = z.infer<typeof propuestaAccionSchema>;

export const ETIQUETA_ACCION_ETAPA: Record<AccionEtapa, string> = {
  idear: "Preparar en Agente ideador",
  ajustar_ideacion: "Llevar ajustes al Agente ideador",
  aprobar_ideacion: "Ir a aprobar en Agente ideador",
  llenar_formatos: "Ir a formatos en Agente ideador",
  evaluar_expediente: "Ir al Agente evaluador",
  redactar_formulacion: "Preparar en Agente formulador",
  ajustar_formulacion: "Llevar ajustes al Agente formulador",
};

export function llevaIndicacionesAccion(accion: AccionEtapa): boolean {
  return (
    accion === "idear" ||
    accion === "ajustar_ideacion" ||
    accion === "redactar_formulacion" ||
    accion === "ajustar_formulacion"
  );
}

/** Lee de forma segura la salida de `proponerAccionEtapa` guardada en un mensaje del chat. */
export function leerPropuestaAccion(valor: unknown): PropuestaAccionEtapa | null {
  const parsed = propuestaAccionSchema.safeParse(valor);
  return parsed.success ? parsed.data : null;
}
