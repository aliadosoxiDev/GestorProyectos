"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { inngest } from "@/inngest/client";
import { formatosSolicitados, ideacionSolicitada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { crearIdeacion } from "./data/crear-ideacion";
import { obtenerIdeacion } from "./data/obtener-ideacion";
import { obtenerUltimaIdeacion } from "./data/obtener-ultima-ideacion";
import { registrarRevisionIdea } from "./data/registrar-revision-idea";
import { ideacionEnProceso } from "./estados";
import { revisionIdeaSchema, solicitudIdeaSchema } from "./schemas";

/** La ideación corre en Inngest: estas acciones solo registran y disparan el evento. */

async function lanzar(valores: { proyectoId: string; iniciadaPor: string; indicaciones: string | null; basadaEn: string | null }) {
  const ideacion = await crearIdeacion(valores);
  await inngest.send(ideacionSolicitada.create({ ideacionId: ideacion.id, proyectoId: valores.proyectoId }));
}

/**
 * Pide a Hugo que proponga la idea del proyecto. Solo en ideación y si no hay
 * otra corriendo. Si ya hay una idea, la nueva parte de ella.
 */
export async function solicitarIdea(input: z.input<typeof solicitudIdeaSchema>) {
  const usuario = await requireUser();
  const { proyectoId, indicaciones } = solicitudIdeaSchema.parse(input);

  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) throw new Error("Proyecto no encontrado");
  if (estado !== "ideacion") throw new Error("Solo se idea un proyecto en ideación");

  const ultima = await obtenerUltimaIdeacion(proyectoId);
  if (ultima && ideacionEnProceso(ultima.estado)) throw new Error("Hugo ya está trabajando en la idea de este proyecto");

  await lanzar({ proyectoId, iniciadaPor: usuario.id, indicaciones: indicaciones || null, basadaEn: ultima?.perfil ? ultima.id : null });
  refresh();
}

/**
 * Aprueba la idea o pide ajustes. Aprobarla lanza el llenado de los formatos
 * del expediente. Pedir ajustes la deja rechazada y lanza otra ideación que
 * parte de ella con el comentario como indicación.
 */
export async function revisarIdea(input: z.input<typeof revisionIdeaSchema>) {
  const usuario = await requireUser();
  const datos = revisionIdeaSchema.parse(input);

  const ideacion = await obtenerIdeacion(datos.ideacionId);
  if (!ideacion) throw new Error("Ideación no encontrada");

  const registrada = await registrarRevisionIdea({
    ideacionId: ideacion.id,
    aprobada: datos.aprobada,
    comentario: datos.comentario || null,
    revisorId: usuario.id,
  });
  if (!registrada) throw new Error("La idea ya no está esperando revisión");

  // Con la idea aprobada, Hugo empieza a armar el expediente llenando los formatos de la ART.
  if (datos.aprobada) {
    await inngest.send(formatosSolicitados.create({ proyectoId: ideacion.proyectoId, ideacionId: ideacion.id }));
  } else if ((await obtenerEstadoProyecto(ideacion.proyectoId)) === "ideacion") {
    await lanzar({ proyectoId: ideacion.proyectoId, iniciadaPor: usuario.id, indicaciones: datos.comentario, basadaEn: ideacion.id });
  }
  refresh();
}
