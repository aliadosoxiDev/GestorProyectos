import type { EmisorObservacion } from "@/db/schema";

/**
 * Observaciones de la ART o del ministerio después de radicar
 * (`docs/planes/2026-12-modelo-central-mga.md`, fase 8). El plazo lo da quien
 * observa, en días calendario: la app no lo calcula, solo lo sigue.
 */

export const NOMBRE_EMISOR: Record<EmisorObservacion, string> = {
  art: "ART",
  ministerio: "Ministerio",
  otra: "Otra entidad",
};

/** Desde cuántos días antes del plazo se avisa que vence pronto. */
export const DIAS_AVISO_OBSERVACION = 3;

export type EstadoObservacion = "respondida" | "abierta" | "por_vencer" | "vencida";

type Observacion = { plazo: string | null; respondidaEn: Date | null };

/** Días calendario entre dos fechas `AAAA-MM-DD`. */
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/** Días que quedan para responder (negativo si venció), o null si no tiene plazo o ya se respondió. */
export function diasParaResponder({ plazo, respondidaEn }: Observacion, hoy: string): number | null {
  if (respondidaEn || !plazo) return null;
  return diasEntre(hoy, plazo);
}

export function estadoObservacion(observacion: Observacion, hoy: string): EstadoObservacion {
  if (observacion.respondidaEn) return "respondida";
  const dias = diasParaResponder(observacion, hoy);
  if (dias === null) return "abierta";
  if (dias < 0) return "vencida";
  return dias <= DIAS_AVISO_OBSERVACION ? "por_vencer" : "abierta";
}

/** "Vence hoy", "Quedan 4 días" o "Venció hace 2 días". Null sin plazo o si ya se respondió. */
export function textoPlazo(observacion: Observacion, hoy: string): string | null {
  const dias = diasParaResponder(observacion, hoy);
  if (dias === null) return null;
  if (dias < 0) return `Venció hace ${-dias} ${dias === -1 ? "día" : "días"}`;
  if (dias === 0) return "Vence hoy";
  return `${dias === 1 ? "Queda 1 día" : `Quedan ${dias} días`}`;
}

/** Las que siguen sin respuesta, primero la de plazo más cercano y al final las que no tienen plazo. */
export function observacionesPendientes<T extends Observacion>(observaciones: readonly T[]): T[] {
  return observaciones
    .filter((o) => !o.respondidaEn)
    .sort((a, b) => (a.plazo ?? "9999-12-31").localeCompare(b.plazo ?? "9999-12-31"));
}
