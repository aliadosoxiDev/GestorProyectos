import type { EtapaRequisito, VerificacionRequisito } from "@/db/schema";

/**
 * Desde cuándo se exige un requisito y cómo se verifica (fase 8 del modelo
 * MGA). Los nombres los comparten el catálogo, la evaluación y los controles.
 */

/** Las etapas en el orden del ciclo del proyecto. */
export const ETAPAS_REQUISITO = ["ideacion", "estructuracion", "formulacion", "radicacion"] as const satisfies readonly EtapaRequisito[];

export const NOMBRE_ETAPA_REQUISITO: Record<EtapaRequisito, string> = {
  ideacion: "Ideación",
  estructuracion: "Estructuración",
  formulacion: "Formulación",
  radicacion: "Radicación",
};

/** La etapa más temprana entre varias, o null si no hay ninguna. */
export function primeraEtapa(etapas: readonly EtapaRequisito[]): EtapaRequisito | null {
  if (etapas.length === 0) return null;
  return etapas.reduce((a, b) => (ETAPAS_REQUISITO.indexOf(a) <= ETAPAS_REQUISITO.indexOf(b) ? a : b));
}

export const VERIFICACIONES = ["expediente", "modelo", "tercero"] as const satisfies readonly VerificacionRequisito[];

/** Cómo se dice al equipo de dónde sale lo que pide el requisito. */
export const NOMBRE_VERIFICACION: Record<VerificacionRequisito, { nombre: string; descripcion: string }> = {
  expediente: { nombre: "Soporte del expediente", descripcion: "El equipo lo sube y el evaluador lo lee" },
  modelo: { nombre: "Lo produce el gestor", descripcion: "Sale del modelo MGA, el presupuesto, el documento técnico o los formatos" },
  tercero: { nombre: "Lo expide un tercero", descripcion: "Un soporte que firma otro y que solo se puede pedir" },
};
