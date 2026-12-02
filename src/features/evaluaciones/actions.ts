"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { proyectoExiste } from "@/features/proyectos/data/proyecto-existe";
import { inngest } from "@/inngest/client";
import { evaluacionRevisada, evaluacionSolicitada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { crearEvaluacion } from "./data/crear-evaluacion";
import { estaEsperandoRevision } from "./data/esta-esperando-revision";
import { revisionSchema } from "./schemas";

/** Las evaluaciones corren en Inngest: estas acciones solo registran y disparan eventos. */

export async function solicitarEvaluacion(proyectoId: string) {
  const usuario = await requireUser();
  const id = z.uuid().parse(proyectoId);
  if (!(await proyectoExiste(id))) throw new Error("Proyecto no encontrado");

  const evaluacion = await crearEvaluacion({ proyectoId: id, iniciadaPor: usuario.id });
  await inngest.send(evaluacionSolicitada.create({ evaluacionId: evaluacion.id, proyectoId: id }));
  refresh();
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
