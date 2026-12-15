"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import { evaluacionRevisada } from "@/inngest/events";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { motivoPorEstimados } from "@/features/presupuesto/domain/estimados";
import { requireUser } from "@/lib/auth";
import { estaEsperandoRevision } from "./data/esta-esperando-revision";
import { evaluacionSinCambios, lanzarEvaluacion, motivoParaNoEvaluar } from "./server/lanzar-evaluacion";
import { revisionSchema } from "./schemas";

/** Las evaluaciones corren en Inngest: estas acciones solo registran y disparan eventos. */

export type ResultadoSolicitud = { estado: "iniciada" } | { estado: "sin_cambios"; evaluadaEn: Date };

/**
 * Inicia una evaluación. Si nada de lo que lee el agente cambió desde la
 * última (misma huella), no la repite: el modelo no da siempre el mismo
 * veredicto y una reevaluación sin cambios solo movería el resultado por
 * azar. `forzar` la repite de todos modos.
 */
export async function solicitarEvaluacion(
  proyectoId: string,
  { forzar = false }: { forzar?: boolean } = {},
): Promise<ResultadoSolicitud> {
  const usuario = await requireUser();
  const id = z.uuid().parse(proyectoId);
  const motivo = await motivoParaNoEvaluar(id);
  if (motivo) throw new Error(motivo);

  if (!forzar) {
    const evaluadaEn = await evaluacionSinCambios(id);
    if (evaluadaEn) return { estado: "sin_cambios", evaluadaEn };
  }

  await lanzarEvaluacion({ proyectoId: id, iniciadaPor: usuario.id });
  refresh();
  return { estado: "iniciada" };
}

export async function revisarEvaluacion(input: z.input<typeof revisionSchema>) {
  const usuario = await requireUser();
  const datos = revisionSchema.parse(input);
  const enRevision = await estaEsperandoRevision(datos.evaluacionId);
  if (!enRevision) {
    throw new Error("La evaluación no está esperando revisión");
  }
  // Aprobar pasa a Formulación, que toma el total del presupuesto: no con estimados de Hugo sin confirmar.
  if (datos.aprobada) {
    const motivo = motivoPorEstimados((await obtenerPresupuesto(enRevision.proyectoId))?.presupuesto, "pasar a Formulación");
    if (motivo) throw new Error(motivo);
  }

  // El flujo de Inngest está pausado esperando este evento y registra la decisión.
  await inngest.send(evaluacionRevisada.create({ ...datos, revisorId: usuario.id }));
  refresh();
}
