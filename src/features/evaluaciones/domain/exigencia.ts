import type { EstadoProyecto, EtapaRequisito, OrigenProyecto, Veredicto } from "@/db/schema";
import { ETAPAS_REQUISITO, NOMBRE_ETAPA_REQUISITO } from "@/features/catalogos/exigencia-requisitos";

/**
 * Requisitos a lo largo del ciclo (`docs/planes/2026-12-modelo-central-mga.md`,
 * fase 8). En un proyecto propio, lo que falta de un requisito que todavía no
 * se exige en la etapa del proyecto queda pendiente y no incumplido: el
 * proyecto no puede tener aún lo que se está formulando. Un proyecto externo
 * llega formulado y se le exige todo desde el principio.
 */

/** La etapa del ciclo en que está el proyecto. Desde listo para radicar, todo se exige. */
export function etapaDelProyecto(estado: EstadoProyecto): EtapaRequisito {
  switch (estado) {
    case "ideacion":
      return "ideacion";
    case "expediente":
    case "en_evaluacion":
    case "en_revision":
      return "estructuracion";
    case "en_formulacion":
      return "formulacion";
    default:
      return "radicacion";
  }
}

export type ContextoExigencia = { estado: EstadoProyecto; origen: OrigenProyecto | null };

/**
 * Si el requisito ya se exige al proyecto. Un proyecto sin origen (creado
 * antes de pedirlo) se trata como propio: los controles de radicación exigen
 * todo de todos modos.
 */
export function esExigible(exigibleDesde: EtapaRequisito, { estado, origen }: ContextoExigencia): boolean {
  if (origen === "externo") return true;
  return ETAPAS_REQUISITO.indexOf(etapaDelProyecto(estado)) >= ETAPAS_REQUISITO.indexOf(exigibleDesde);
}

/** El veredicto como se cuenta en la etapa: lo que falta de un requisito que aún no se exige es pendiente. */
export type VeredictoEnEtapa = Veredicto | "pendiente";

export function veredictoEnEtapa(veredicto: Veredicto, exigibleDesde: EtapaRequisito, contexto: ContextoExigencia): VeredictoEnEtapa {
  if (veredicto !== "no_cumple" && veredicto !== "parcial") return veredicto;
  return esExigible(exigibleDesde, contexto) ? veredicto : "pendiente";
}

/** El texto que acompaña a un requisito pendiente, p. ej. "Se exige desde Formulación". */
export const textoPendiente = (exigibleDesde: EtapaRequisito) => `Se exige desde ${NOMBRE_ETAPA_REQUISITO[exigibleDesde]}`;


/** Un resultado con el veredicto como se cuenta en la etapa y el que dio el evaluador. */
export type EnEtapa<R> = Omit<R, "veredicto"> & { veredicto: VeredictoEnEtapa; veredictoEvaluador: Veredicto };

/**
 * Los resultados con el veredicto como se cuenta en la etapa, sin perder el
 * del evaluador (`veredictoEvaluador`).
 */
export function resultadosEnEtapa<R extends { veredicto: Veredicto; requisito: { exigibleDesde: EtapaRequisito } }>(
  resultados: readonly R[],
  contexto: ContextoExigencia,
): EnEtapa<R>[] {
  return resultados.map((r) => ({ ...r, veredicto: veredictoEnEtapa(r.veredicto, r.requisito.exigibleDesde, contexto), veredictoEvaluador: r.veredicto }));
}
