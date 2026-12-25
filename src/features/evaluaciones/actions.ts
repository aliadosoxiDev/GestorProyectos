"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { YA_NO_CORRE } from "@/lib/detencion";
import { detenerEvaluacionDe, evaluacionSinCambios, lanzarEvaluacion, motivoParaNoEvaluar } from "./server/lanzar-evaluacion";
import { revisarEvaluacionDe } from "./server/revisar-evaluacion";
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

/** Detiene la evaluación en curso: no guarda resultados y se puede volver a pedir enseguida. */
export async function detenerEvaluacion(evaluacionId: string) {
  await requireUser();
  const detenida = await detenerEvaluacionDe(z.uuid().parse(evaluacionId));
  refresh();
  return detenida ? undefined : { error: YA_NO_CORRE };
}

export async function revisarEvaluacion(input: z.input<typeof revisionSchema>) {
  const usuario = await requireUser();
  const datos = revisionSchema.parse(input);
  const motivo = await revisarEvaluacionDe({ ...datos, revisorId: usuario.id });
  if (motivo) throw new Error(motivo);
  refresh();
}
