"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { revisionIdeaSchema } from "@/features/ideacion/schemas";
import { inngest } from "@/inngest/client";
import { formatosCancelados } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { YA_NO_CORRE } from "@/lib/detencion";
import { detenerFormatosDe } from "./data/detener-formatos";
import { FORMATOS, type IdFormato } from "./domain/catalogo";
import { aprobarIdeaDe } from "./server/aprobar-idea";
import { lanzarFormatosDe } from "./server/lanzar-formatos";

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

  const res = await lanzarFormatosDe({ proyectoId: id });
  if (!res.ok) throw new Error(res.error);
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

  const res = await lanzarFormatosDe({ proyectoId, formato });
  if (!res.ok) throw new Error(res.error);
  refresh();
}
