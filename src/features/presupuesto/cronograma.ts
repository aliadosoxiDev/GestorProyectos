import type { ActividadCronograma, Cronograma, EtapaCronograma } from "@/db/schema";

/** La plantilla de cronograma divide cada mes en 4 semanas. */
export const SEMANAS_POR_MES = 4;

/** La plantilla llega hasta la semana 4 del mes 15. */
export const SEMANAS_EN_PLANTILLA = 16 * SEMANAS_POR_MES;

/** Semana siguiente a la última de la actividad. */
export const finDe = (a: Pick<ActividadCronograma, "inicio" | "semanas">) => a.inicio + a.semanas;

/** Mes de la plantilla (desde 0) en que cae una semana. */
export const mesDe = (semana: number) => Math.floor(semana / SEMANAS_POR_MES);

/** Meses completos o empezados que ocupa un tramo de semanas. */
export const mesesDe = (semanas: number) => Math.ceil(semanas / SEMANAS_POR_MES);

export type Tramo = { inicio: number; fin: number; semanas: number; meses: number };

/** De la primera semana a la última de un grupo de actividades. Null si no hay ninguna. */
export function tramoDe(actividades: readonly ActividadCronograma[]): Tramo | null {
  if (actividades.length === 0) return null;
  const inicio = Math.min(...actividades.map((a) => a.inicio));
  const fin = Math.max(...actividades.map(finDe));
  return { inicio, fin, semanas: fin - inicio, meses: mesesDe(fin - inicio) };
}

/**
 * El resumen del pie de la plantilla: cuánto dura el proyecto, la gerencia,
 * las actividades propias del proyecto y la interventoría. Las actividades
 * propias son las de ejecución enlazadas a un componente del presupuesto.
 */
export function resumenCronograma(cronograma: Cronograma) {
  const de = (etapa: EtapaCronograma) => cronograma.actividades.filter((a) => a.etapa === etapa);
  return {
    proyecto: tramoDe(cronograma.actividades),
    gerencia: tramoDe(de("gerencia")),
    actividades: tramoDe(de("ejecucion").filter((a) => a.componenteId !== null)),
    interventoria: tramoDe(de("interventoria")),
  };
}
