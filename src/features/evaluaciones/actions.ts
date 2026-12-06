"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { catalogoDe } from "@/features/proyectos/clasificacion";
import { obtenerClasificacion } from "@/features/proyectos/data/obtener-clasificacion";
import { inngest } from "@/inngest/client";
import { evaluacionRevisada, evaluacionSolicitada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { crearEvaluacion } from "./data/crear-evaluacion";
import { estaEsperandoRevision } from "./data/esta-esperando-revision";
import { obtenerInsumos } from "./data/obtener-insumos";
import { obtenerUltimaEvaluacion } from "./data/obtener-ultima-evaluacion";
import { huellaEvaluacion } from "./server/huella";
import { revisionSchema } from "./schemas";

/** Las evaluaciones corren en Inngest: estas acciones solo registran y disparan eventos. */

/** Estados de una evaluación que dejó un resultado. */
const TERMINADA = new Set(["esperando_revision", "aprobada", "rechazada"]);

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
  const proyecto = await obtenerClasificacion(id);
  if (!proyecto) throw new Error("Proyecto no encontrado");
  if (proyecto.estado === "ideacion" || !catalogoDe(proyecto) || !proyecto.entidad) {
    throw new Error("El proyecto está en ideación: pásalo a estructuración y completa la clasificación normativa antes de evaluarlo.");
  }

  if (!forzar) {
    const ultima = await obtenerUltimaEvaluacion(id);
    if (ultima?.huella && TERMINADA.has(ultima.estado)) {
      const insumos = await obtenerInsumos(id);
      // Si no se puede calcular (p. ej. el worker local no responde), se evalúa.
      const huella = insumos ? await huellaEvaluacion(insumos).catch(() => null) : null;
      if (huella === ultima.huella) return { estado: "sin_cambios", evaluadaEn: ultima.createdAt };
    }
  }

  const evaluacion = await crearEvaluacion({ proyectoId: id, iniciadaPor: usuario.id });
  await inngest.send(evaluacionSolicitada.create({ evaluacionId: evaluacion.id, proyectoId: id }));
  refresh();
  return { estado: "iniciada" };
}

export async function revisarEvaluacion(input: z.input<typeof revisionSchema>) {
  const usuario = await requireUser();
  const datos = revisionSchema.parse(input);
  if (!(await estaEsperandoRevision(datos.evaluacionId))) {
    throw new Error("La evaluación no está esperando revisión");
  }

  // El flujo de Inngest está pausado esperando este evento y registra la decisión.
  await inngest.send(evaluacionRevisada.create({ ...datos, revisorId: usuario.id }));
  refresh();
}
