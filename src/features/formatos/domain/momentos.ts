import type { DocumentoRequisito, EstadoProyecto } from "@/db/schema";
import { etapaDe } from "@/features/proyectos/domain/etapas";

/**
 * Los momentos del proyecto en que Hugo llena formatos, en orden: al aprobar
 * la idea, al pasar a Estructuración, al pasar a Formulación y al aprobar el
 * documento técnico.
 */
const MOMENTOS = ["ideacion", "estructuracion", "formulacion", "documento_aprobado"] as const;
export type MomentoFormato = (typeof MOMENTOS)[number];

/**
 * Desde cuándo hay con qué llenar los formatos de cada entregable y por qué
 * se espera. Los que no están aquí se llenan con la idea aprobada.
 */
const ESPERA: Partial<Record<DocumentoRequisito, { desde: MomentoFormato; motivo: string }>> = {
  riesgos: { desde: "estructuracion", motivo: "Hugo la llena al pasar a Estructuración, cuando se conocen mejor las amenazas del sitio." },
  mga: { desde: "formulacion", motivo: "Hugo la llena al pasar a Formulación, con el modelo MGA y el presupuesto ya trabajados." },
  carta: { desde: "documento_aprobado", motivo: "Hugo la llena al aprobar el documento técnico, con el valor y el plazo definitivos." },
};

/** En qué momento va el proyecto. Desde listo para radicar, el documento ya se aprobó. */
export function momentoDelProyecto(estado: EstadoProyecto, documentoAprobado: boolean): MomentoFormato {
  const { id } = etapaDe(estado);
  if (id !== "formulacion") return id;
  return documentoAprobado || estado !== "en_formulacion" ? "documento_aprobado" : "formulacion";
}

/** Por qué un entregable todavía no se llena, o null si el proyecto ya llegó a su momento. */
export function motivoDeEspera(entregable: DocumentoRequisito, momento: MomentoFormato): string | null {
  const espera = ESPERA[entregable];
  return espera && MOMENTOS.indexOf(momento) < MOMENTOS.indexOf(espera.desde) ? espera.motivo : null;
}
