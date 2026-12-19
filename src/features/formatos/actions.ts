"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { armarModeloMgaSinBloquear } from "@/features/mga/server/armar-modelo-mga";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { obtenerIdeacion } from "@/features/ideacion/data/obtener-ideacion";
import { registrarRevisionIdea } from "@/features/ideacion/data/registrar-revision-idea";
import { revisionIdeaSchema } from "@/features/ideacion/schemas";
import { inngest } from "@/inngest/client";
import { formatosSolicitados } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { listarFormatos } from "./data/listar-formatos";
import { formatosEnProceso } from "./domain/estados";
import { prepararFormatosIdea } from "./server/preparar-formatos-idea";

/**
 * Aprueba la idea en revisión, deja listos en cola los formatos del expediente
 * para que aparezcan de inmediato en el paso 3 y dispara su llenado en Inngest.
 */
export async function aprobarIdea(input: { ideacionId: string; comentario?: string | null }) {
  const usuario = await requireUser();
  const datos = revisionIdeaSchema.parse({ ...input, aprobada: true });

  const ideacion = await obtenerIdeacion(datos.ideacionId);
  if (!ideacion) throw new Error("Ideación no encontrada");

  const registrada = await registrarRevisionIdea({
    ideacionId: ideacion.id,
    aprobada: true,
    comentario: datos.comentario || null,
    revisorId: usuario.id,
  });
  if (!registrada) throw new Error("La idea ya no está esperando revisión");

  await prepararFormatosIdea({ proyectoId: ideacion.proyectoId, ideacionId: ideacion.id });
  await inngest.send(formatosSolicitados.create({ proyectoId: ideacion.proyectoId, ideacionId: ideacion.id }));
  await armarModeloMgaSinBloquear(ideacion.proyectoId);
  refresh();
}

/**
 * Vuelve a llenar los formatos del expediente con la última idea aprobada,
 * p. ej. después de elegir la opción de vinculación para que salga la carta.
 * Los deja en pendiente aquí para que la página lo muestre de inmediato. El
 * llenado corre en Inngest.
 */
export async function llenarFormatos(proyectoId: string) {
  await requireUser();
  const id = z.uuid().parse(proyectoId);

  const idea = await obtenerIdeaAprobada(id);
  if (!idea) throw new Error("Primero aprueba la idea del proyecto");
  if (formatosEnProceso(await listarFormatos(id))) throw new Error("Hugo ya está llenando los formatos de este proyecto");

  await prepararFormatosIdea({ proyectoId: id, ideacionId: idea.id });
  await inngest.send(formatosSolicitados.create({ proyectoId: id, ideacionId: idea.id }));
  refresh();
}
