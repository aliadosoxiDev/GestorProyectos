import type { Certificado, EstadoEvaluacion, EstadoFormulacion, EstadoIdeacion, FilaPresupuesto, FormatoLlenado, PlanCertificados } from "@/db/schema";
import { certificadosEnProceso } from "@/features/certificados/domain/estados";
import { evaluacionEnProceso, evaluacionVencida } from "@/features/evaluaciones/domain/estados";
import { formatosEnProceso } from "@/features/formatos/domain/estados";
import { formulacionEnProceso, formulacionVencida, PASOS_EN_PROCESO as PASOS_DOCUMENTO } from "@/features/formulacion/domain/estados";
import { ideacionVencida, PASOS_EN_PROCESO as PASOS_IDEA } from "@/features/ideacion/domain/estados";
import { conEstadoVigente } from "@/features/presupuesto/domain/estado";
import { rutaEscritorio } from "@/features/proyectos/domain/escritorio";

type Corrida<E> = { id: string; estado: E; updatedAt: Date };

/** Lo que Hugo tiene en marcha. `id` es lo que recibe la acción que lo detiene. */
export type TrabajoHugo = {
  tipo: "idea" | "formatos" | "evaluacion" | "presupuesto" | "certificados" | "documento";
  id: string;
  titulo: string;
  detalle: string;
  href: string;
};

type Insumos = {
  proyectoId: string;
  ideacion: Corrida<EstadoIdeacion> | null | undefined;
  formatos: readonly Pick<FormatoLlenado, "estado" | "updatedAt">[];
  evaluacion: Corrida<EstadoEvaluacion> | null | undefined;
  presupuesto: Pick<FilaPresupuesto, "estado" | "armandoDesde" | "updatedAt" | "error"> | null;
  paquete: {
    plan: Pick<PlanCertificados, "estado" | "updatedAt"> | null;
    certificados: readonly Pick<Certificado, "estado" | "updatedAt" | "descartado">[];
  };
  formulacion: Corrida<EstadoFormulacion> | null | undefined;
};

const EN_COLA = "En cola";

/**
 * Los trabajos largos de Hugo que siguen en marcha en un proyecto, en el orden
 * de sus etapas. Uno que se cayó o que espera respuestas del equipo no cuenta:
 * no hay nada que detener.
 */
export function trabajosEnCurso(i: Insumos, ahora = new Date()): TrabajoHugo[] {
  const { proyectoId, ideacion, evaluacion, formulacion, paquete } = i;
  const trabajos: TrabajoHugo[] = [];
  const ms = ahora.getTime();

  const pasoIdea = ideacion && !ideacionVencida(ideacion, ahora) && ideacion.estado in PASOS_IDEA ? PASOS_IDEA[ideacion.estado as keyof typeof PASOS_IDEA] : null;
  if (ideacion && pasoIdea) {
    trabajos.push({ tipo: "idea", id: ideacion.id, titulo: "Idea", detalle: pasoIdea, href: rutaEscritorio(proyectoId, "idea", "ficha") });
  }

  const formatos = i.formatos.filter((f) => formatosEnProceso([f], ms)).length;
  if (formatos > 0) {
    trabajos.push({
      tipo: "formatos", id: proyectoId, titulo: "Formatos",
      detalle: formatos === 1 ? "Falta 1 por llenar" : `Faltan ${formatos} por llenar`,
      href: rutaEscritorio(proyectoId, "idea", "formatos"),
    });
  }

  const planificando = paquete.plan !== null && certificadosEnProceso([paquete.plan], ms);
  const certificados = paquete.certificados.filter((c) => !c.descartado && certificadosEnProceso([c], ms)).length;
  if (planificando || certificados > 0) {
    trabajos.push({
      tipo: "certificados", id: proyectoId, titulo: "Certificados",
      detalle: planificando ? "Hugo prepara el paquete" : certificados === 1 ? "Falta 1 por redactar" : `Faltan ${certificados} por redactar`,
      href: rutaEscritorio(proyectoId, "certificados"),
    });
  }

  if (conEstadoVigente(i.presupuesto, ahora)?.estado === "armando") {
    trabajos.push({
      tipo: "presupuesto", id: proyectoId, titulo: "Presupuesto y cronograma",
      detalle: "Hugo los arma con el expediente",
      href: rutaEscritorio(proyectoId, "presupuesto"),
    });
  }

  if (evaluacion && evaluacionEnProceso(evaluacion.estado) && !evaluacionVencida(evaluacion, ahora)) {
    trabajos.push({
      tipo: "evaluacion", id: evaluacion.id, titulo: "Evaluación",
      detalle: evaluacion.estado === "pendiente" ? EN_COLA : "Hugo contrasta el expediente con los requisitos",
      href: rutaEscritorio(proyectoId, "evaluacion", "requisitos"),
    });
  }

  if (formulacion && formulacionEnProceso(formulacion.estado) && !formulacionVencida(formulacion, ahora)) {
    trabajos.push({
      tipo: "documento", id: formulacion.id, titulo: "Documento técnico",
      detalle: formulacion.estado in PASOS_DOCUMENTO ? PASOS_DOCUMENTO[formulacion.estado as keyof typeof PASOS_DOCUMENTO] : EN_COLA,
      href: rutaEscritorio(proyectoId, "documento"),
    });
  }
  return trabajos;
}
