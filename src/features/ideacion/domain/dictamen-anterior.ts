import type { ObservacionIdea, PerfilIdea, ValidacionIdea } from "@/db/schema";
import type { SeguimientoObservacion } from "../schemas";
import { numeroDeEtiqueta, textoVeredicto } from "./validacion";

/** Lo último que dijo el validador y la ficha que revisó. `perfil` es null en las ideas de antes de guardarla. */
export type DictamenAnterior = { validacion: ValidacionIdea; perfil: PerfilIdea | null };

const MAX_TEXTO = 1500;

/** Un valor de la ficha como texto, sin depender del orden de sus claves: Postgres lo cambia al guardar un jsonb. */
function comoTexto(v: unknown): string {
  if (typeof v === "string") return v;
  return JSON.stringify(v ?? null, (_, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}

/** Qué cambió entre dos fichas, campo por campo. Lo que dice ahora ya va en la idea: aquí va lo que decía. */
export function cambiosEntre(antes: PerfilIdea, ahora: PerfilIdea): string[] {
  return (Object.keys(ahora) as (keyof PerfilIdea)[]).flatMap((campo) => {
    const [a, b] = [antes[campo], ahora[campo]];
    if (comoTexto(a) === comoTexto(b)) return [];
    if (!Array.isArray(a) || !Array.isArray(b)) return [`- ${campo}: antes decía "${comoTexto(a).slice(0, MAX_TEXTO)}"`];
    const [previos, actuales] = [a.map(comoTexto), b.map(comoTexto)];
    const quitados = previos.filter((x) => !actuales.includes(x)).map((x) => `- ${campo}: se quitó "${x.slice(0, MAX_TEXTO)}"`);
    const nuevos = actuales.filter((x) => !previos.includes(x)).map((x) => `- ${campo}: se agregó "${x.slice(0, MAX_TEXTO)}"`);
    return quitados.length + nuevos.length > 0 ? [...quitados, ...nuevos] : [`- ${campo}: cambió el orden`];
  });
}

/** Las observaciones del modelo en el dictamen anterior. Las del código se calculan de nuevo en cada revisión. */
export const porSeguir = (anterior: DictamenAnterior | null) => anterior?.validacion.observaciones.filter((o) => o.origen !== "codigo") ?? [];

/**
 * Las observaciones anteriores que siguen en pie, tal como estaban. Se conserva
 * toda la que el validador no dé por resuelta o equivocada: con la regla solo
 * en las instrucciones, las olvidaba o les cambiaba la severidad.
 */
export function observacionesQueSiguen(anterior: DictamenAnterior | null, seguimiento: readonly SeguimientoObservacion[]): ObservacionIdea[] {
  const cerradas = new Set(seguimiento.filter((s) => s.estado !== "sigue" && s.motivo.trim()).map((s) => numeroDeEtiqueta(s.etiqueta, "A")));
  return porSeguir(anterior).filter((_, i) => !cerradas.has(i + 1));
}

/** El dictamen anterior como lo lee el validador, para que no cambie de criterio sin una razón. */
export function textoDictamenAnterior(anterior: DictamenAnterior | null, ahora: PerfilIdea): string {
  if (!anterior) return "";
  const cambios = anterior.perfil ? cambiosEntre(anterior.perfil, ahora) : null;
  const queCambio = !cambios
    ? "No quedó registro de qué cambió desde entonces: compáralo con la idea."
    : cambios.length > 0
      ? cambios.join("\n")
      : "La ficha no cambió.";
  const observaciones = porSeguir(anterior).map((o, i) => `A${i + 1}. [${o.severidad}] ${o.aspecto}: ${o.detalle} Qué cambiar: ${o.sugerencia}`);
  return (
    `=== TU DICTAMEN ANTERIOR ===\n${textoVeredicto(anterior.validacion)}\n${observaciones.join("\n") || "Sin observaciones por seguir."}\n\n` +
    `=== QUÉ CAMBIÓ EN LA FICHA DESDE ESE DICTAMEN ===\n${queCambio}`
  );
}
