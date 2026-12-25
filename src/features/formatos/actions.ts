"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { obtenerIdeaAprobada } from "@/features/ideacion/data/obtener-idea-aprobada";
import { revisionIdeaSchema } from "@/features/ideacion/schemas";
import { inngest } from "@/inngest/client";
import { formatosCancelados, formatosSolicitados } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { YA_NO_CORRE } from "@/lib/detencion";
import { detenerFormatosDe } from "./data/detener-formatos";
import { encolarFormato } from "./data/encolar-formato";
import { listarFormatos } from "./data/listar-formatos";
import { obtenerInsumosFormatos } from "./data/obtener-insumos-formatos";
import { FORMATOS, type IdFormato } from "./domain/catalogo";
import { formatosEnProceso } from "./domain/estados";
import { aprobarIdeaDe } from "./server/aprobar-idea";
import { planFormatos } from "./server/plan-formatos";
import { prepararFormatosIdea } from "./server/preparar-formatos-idea";

/**
 * Aprueba la idea en revisión, deja listos en cola los formatos del expediente
 * para que aparezcan de inmediato en el paso 3 y dispara su llenado en Inngest.
 */
export async function aprobarIdea(input: { ideacionId: string; comentario?: string | null }) {
  const usuario = await requireUser();
  const datos = revisionIdeaSchema.parse({ ...input, aprobada: true });

  const motivo = await aprobarIdeaDe({ ideacionId: datos.ideacionId, comentario: datos.comentario || null, revisorId: usuario.id });
  if (motivo) throw new Error(motivo);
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

/** Detiene los formatos en cola o llenándose. Los que ya quedaron listos siguen en el expediente. */
export async function detenerFormatos(proyectoId: string) {
  await requireUser();
  const id = z.uuid().parse(proyectoId);
  const detenidos = await detenerFormatosDe(id);
  if (detenidos) {
    // Si no se puede avisar, la corrida se detiene sola al ver que los formatos ya no están en proceso.
    await inngest
      .send(formatosCancelados.create({ proyectoId: id }))
      .catch((err: unknown) => console.warn("formatos: no se pudo avisar a Inngest que se cancelaron:", err));
  }
  refresh();
  return detenidos ? undefined : { error: YA_NO_CORRE };
}

const formatoIndividualSchema = z.object({
  proyectoId: z.uuid(),
  formato: z.string().refine((id): id is IdFormato => id in FORMATOS, "Formato no válido"),
});

/**
 * Llena un solo formato sin volver a correr los demás: uno que falló, uno que
 * se rehace o uno que el equipo quiere en borrador antes de su etapa.
 */
export async function rehacerFormato(input: { proyectoId: string; formato: string }) {
  await requireUser();
  const { proyectoId, formato } = formatoIndividualSchema.parse(input);

  const idea = await obtenerIdeaAprobada(proyectoId);
  if (!idea) throw new Error("Primero aprueba la idea del proyecto");
  if (formatosEnProceso(await listarFormatos(proyectoId))) throw new Error("Hugo ya está llenando los formatos de este proyecto");

  const insumos = await obtenerInsumosFormatos({ proyectoId, ideacionId: idea.id });
  if (!insumos) throw new Error("Proyecto no encontrado");
  const { aplicables } = await planFormatos(insumos.proyecto, insumos.perfil);
  if (!aplicables.includes(formato)) throw new Error("Ese formato no aplica al proyecto");
  await encolarFormato({ proyectoId, formato, ideacionId: idea.id });

  await inngest.send(formatosSolicitados.create({ proyectoId, ideacionId: idea.id, formato }));
  refresh();
}
