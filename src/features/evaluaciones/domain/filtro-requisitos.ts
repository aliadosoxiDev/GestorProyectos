import type { RespuestaComprobacion, VotosVeredicto } from "@/db/schema";
import type { VeredictoEnEtapa } from "./exigencia";

/**
 * Filtros del detalle por requisito. Los comparten la tabla y la descarga,
 * que exporta lo mismo que se está viendo.
 */
export type FiltroRequisitos = "todos" | VeredictoEnEtapa | "sin_consenso";

export const FILTROS_REQUISITOS: { id: FiltroRequisitos; etiqueta: string }[] = [
  { id: "todos", etiqueta: "Todos" },
  { id: "cumple", etiqueta: "Cumplen" },
  { id: "parcial", etiqueta: "Parciales" },
  { id: "no_cumple", etiqueta: "Faltan" },
  { id: "pendiente", etiqueta: "Pendientes" },
  { id: "no_aplica", etiqueta: "No aplican" },
  { id: "sin_consenso", etiqueta: "Sin consenso" },
];

export const esFiltroRequisitos = (valor: string | null): valor is FiltroRequisitos =>
  FILTROS_REQUISITOS.some((f) => f.id === valor);

type ResultadoFiltrable = {
  veredicto: VeredictoEnEtapa;
  discrepancias: readonly unknown[];
  comprobaciones: readonly { respuesta: RespuestaComprobacion; votos: Record<RespuestaComprobacion, number> | null }[];
  votos?: VotosVeredicto | null;
};

/** Las corridas no coincidieron en el veredicto o, si tiene comprobaciones, en alguna respuesta. */
export const sinConsenso = (r: ResultadoFiltrable) =>
  r.discrepancias.length > 0 ||
  r.comprobaciones.some((c) => c.votos !== null && c.votos[c.respuesta] < Object.values(c.votos).reduce((a, b) => a + b, 0));

export const pasaFiltro = (r: ResultadoFiltrable, filtro: FiltroRequisitos) =>
  filtro === "todos" ? true : filtro === "sin_consenso" ? sinConsenso(r) : r.veredicto === filtro;
