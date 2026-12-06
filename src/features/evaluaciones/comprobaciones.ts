import type { ComprobacionRequisito, RespuestaComprobacion, Veredicto } from "@/db/schema";
import type { ResultadoSalida, SalidaEvaluador } from "./schemas";

/**
 * Comprobaciones: las preguntas concretas en que se parte un requisito del
 * catálogo. El evaluador responde cada una (sí, no, no aplica) con su
 * evidencia, y el veredicto del requisito lo decide `veredictoPorComprobaciones`,
 * no el modelo. Una pregunta puntual sobre un documento varía menos entre
 * corridas que un juicio de conjunto, y el modelo no puede exigir algo que no
 * esté en la lista (p. ej. traer una exigencia de otra tipología del Anexo 1).
 * Ver docs/decisiones/2026-12-comprobaciones-por-requisito.md.
 */

/** Las comprobaciones de un requisito que aplican a la tipología del proyecto. */
export function comprobacionesQueAplican(
  comprobaciones: readonly ComprobacionRequisito[],
  tipologia: string | null,
): ComprobacionRequisito[] {
  return comprobaciones.filter((c) => c.tipologias.length === 0 || (tipologia !== null && c.tipologias.includes(tipologia)));
}

/** Por código de requisito, las comprobaciones que aplican al proyecto. Sin entrada si no le aplica ninguna. */
export function comprobacionesDelProyecto(
  requisitos: readonly { codigo: string; comprobaciones: readonly ComprobacionRequisito[] }[],
  tipologia: string | null,
): Map<string, ComprobacionRequisito[]> {
  const mapa = new Map<string, ComprobacionRequisito[]>();
  for (const r of requisitos) {
    const lista = comprobacionesQueAplican(r.comprobaciones, tipologia);
    if (lista.length > 0) mapa.set(r.codigo, lista);
  }
  return mapa;
}

/** Va en las instrucciones del evaluador. */
export const INSTRUCCIONES_COMPROBACIONES = `Comprobaciones:
- Algunos requisitos del catálogo traen una lista de comprobaciones. En esos, responde cada comprobación por su id exacto, sin omitir ninguna: "si" si el expediente lo trae, "no" si no lo trae o lo trae incompleto. "no_aplica" solo en las que tienen condición y la condición no se da en este proyecto. En los requisitos sin comprobaciones deja la lista vacía.
- En la evidencia di en qué documento lo viste y qué dice, o qué falta. Una o dos frases.
- Cuando una comprobación pide un certificado, solo cuenta si el certificado mismo está en el expediente. Que otro documento lo mencione, lo cite o lo liste como anexo no es el certificado: la respuesta es "no".
- Las comprobaciones son la lista completa de lo que se revisa en ese requisito: no agregues exigencias que no estén en ellas.
- El veredicto de esos requisitos se calcula con tus respuestas. La justificación resume las respuestas.`;

/** Texto de las comprobaciones de un requisito para el catálogo del prompt. */
export function textoComprobaciones(comprobaciones: readonly ComprobacionRequisito[]): string {
  return [
    "  Comprobaciones:",
    ...comprobaciones.map(
      (c) => `  - [${c.id}] ${c.pregunta} (${c.fuente})${c.condicion ? ` Condición: ${c.condicion}` : ""}`,
    ),
  ].join("\n");
}

type Respuesta = ResultadoSalida["comprobaciones"][number];

/**
 * Las respuestas del modelo llevadas a la lista del catálogo, en su orden:
 * una que falta, o un "no aplica" en una comprobación sin condición, cuenta
 * como "no" (no hay evidencia de que se cumpla). Las que no están en la lista
 * se descartan.
 */
export function respuestasEfectivas(
  comprobaciones: readonly ComprobacionRequisito[],
  respuestas: readonly Respuesta[],
): Respuesta[] {
  const porId = new Map(respuestas.map((r) => [r.id, r]));
  return comprobaciones.map((c) => {
    const r = porId.get(c.id);
    if (!r) return { id: c.id, respuesta: "no", evidencia: "El evaluador no respondió esta comprobación." };
    if (r.respuesta === "no_aplica" && !c.condicion) return { ...r, respuesta: "no" };
    return r;
  });
}

/**
 * El veredicto de un requisito según sus respuestas efectivas: todas "si",
 * cumple. Ninguna "si", no cumple. Alguna "no", parcial. Si ninguna aplica,
 * no aplica.
 */
export function veredictoPorComprobaciones(respuestas: readonly { respuesta: RespuestaComprobacion }[]): Veredicto {
  const aplicables = respuestas.filter((r) => r.respuesta !== "no_aplica");
  if (aplicables.length === 0) return "no_aplica";
  const si = aplicables.filter((r) => r.respuesta === "si").length;
  if (si === aplicables.length) return "cumple";
  if (si === 0) return "no_cumple";
  return "parcial";
}

/** Lo que pasó en un requisito con comprobaciones, para medir el evaluador. */
export type DetalleComprobaciones = {
  codigo: string;
  /** El veredicto que dio el modelo. */
  veredictoModelo: Veredicto;
  /** El que sale de las respuestas, que es el que queda. */
  veredicto: Veredicto;
  respuestas: Respuesta[];
};

/**
 * Deja cada requisito con comprobaciones con sus respuestas efectivas y el
 * veredicto que sale de ellas. Los demás quedan sin comprobaciones, aunque el
 * modelo haya respondido alguna. Devuelve también el detalle de los cambios.
 */
export function aplicarComprobaciones(
  salida: SalidaEvaluador,
  comprobaciones: ReadonlyMap<string, readonly ComprobacionRequisito[]>,
): { salida: SalidaEvaluador; detalle: DetalleComprobaciones[] } {
  const detalle: DetalleComprobaciones[] = [];
  const resultados = salida.resultados.map((r): ResultadoSalida => {
    const lista = comprobaciones.get(r.codigo);
    if (!lista) return { ...r, comprobaciones: [] };
    const respuestas = respuestasEfectivas(lista, r.comprobaciones);
    const veredicto = veredictoPorComprobaciones(respuestas);
    detalle.push({ codigo: r.codigo, veredictoModelo: r.veredicto, veredicto, respuestas });
    const faltan = lista.filter((_, i) => respuestas[i].respuesta === "no");
    const accionRequerida =
      veredicto === "cumple" || veredicto === "no_aplica"
        ? null
        : (r.accionRequerida ?? `Aportar o completar: ${faltan.map((c) => c.pregunta).join(" ")}`);
    return { ...r, comprobaciones: respuestas, veredicto, accionRequerida };
  });
  return { salida: { ...salida, resultados }, detalle };
}
