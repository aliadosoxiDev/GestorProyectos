import type { Veredicto } from "@/db/schema";
import { cumplimientoDe } from "./pasos";

/** Lo que importa de una evaluación para medir su estabilidad. */
type Evaluada = {
  resultados: readonly { codigo: string; veredicto: Veredicto }[];
  riesgos: readonly { codigo: string | null }[];
};

export type ReporteEstabilidad = {
  /** Veredicto de cada evaluación por requisito (null si esa evaluación no lo trajo). */
  requisitos: { codigo: string; veredictos: (Veredicto | null)[]; estable: boolean }[];
  /** Fracción de requisitos con el mismo veredicto en todas las evaluaciones. */
  acuerdo: number;
  /** Porcentaje de cumplimiento de cada evaluación, como lo muestra la app. */
  porcentajes: (number | null)[];
  /** Requisitos con riesgo (o "general") y en cuántas evaluaciones aparecieron. */
  riesgos: { codigo: string | null; evaluaciones: number }[];
};

/**
 * Compara varias evaluaciones del mismo expediente: qué requisitos cambian
 * de veredicto, cuánto se mueve el porcentaje y qué riesgos se repiten.
 */
export function medirEstabilidad(evaluaciones: readonly Evaluada[]): ReporteEstabilidad {
  const codigos = [...new Set(evaluaciones.flatMap((e) => e.resultados.map((r) => r.codigo)))];
  const requisitos = codigos.map((codigo) => {
    const veredictos = evaluaciones.map((e) => e.resultados.find((r) => r.codigo === codigo)?.veredicto ?? null);
    return { codigo, veredictos, estable: veredictos.every((v) => v !== null && v === veredictos[0]) };
  });

  const apariciones = new Map<string | null, number>();
  for (const e of evaluaciones) {
    for (const codigo of new Set(e.riesgos.map((r) => r.codigo))) {
      apariciones.set(codigo, (apariciones.get(codigo) ?? 0) + 1);
    }
  }

  return {
    requisitos,
    acuerdo: requisitos.length > 0 ? requisitos.filter((r) => r.estable).length / requisitos.length : 1,
    porcentajes: evaluaciones.map((e) => cumplimientoDe(e.resultados).porcentaje),
    riesgos: [...apariciones]
      .map(([codigo, evaluaciones]) => ({ codigo, evaluaciones }))
      .sort((a, b) => b.evaluaciones - a.evaluaciones),
  };
}
