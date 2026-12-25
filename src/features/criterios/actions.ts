"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import { criteriosCancelados, criteriosSolicitados } from "@/inngest/events";
import { buscarDocumento } from "@/features/referencia/server/indice";
import { requireUser, type Usuario } from "@/lib/auth";
import { DETENIDO_POR_EL_EQUIPO, YA_NO_CORRE } from "@/lib/detencion";
import { aprobarPropuesta as aprobar } from "./data/aprobar-propuesta";
import { crearPropuesta } from "./data/crear-propuesta";
import { descartarPropuesta as descartar } from "./data/descartar-propuesta";
import { editarCriterios as editar } from "./data/editar-criterios";
import { marcarPropuestaFallida } from "./data/marcar-propuesta-fallida";
import { vencerPropuestas } from "./data/vencer-propuestas";
import { limiteLectura } from "./domain/lectura";
import { aprenderSchema, aprobarSchema, editarSchema } from "./schemas";

/**
 * Los criterios llegan a todos los agentes de los proyectos de la línea: como
 * la biblioteca, solo los cambian quienes tienen `admin`.
 */
function exigirAdmin(usuario: Usuario) {
  if (!usuario.admin) throw new Error("Solo un administrador puede cambiar los criterios");
}

export type ResultadoCriterios = { ok: true } | { error: string };

/** Cancela la lectura en Inngest. Si no se puede avisar, se detiene sola al ver que ya no está en curso. */
async function avisarCancelada(propuestaId: string) {
  await inngest
    .send(criteriosCancelados.create({ propuestaId }))
    .catch((err: unknown) => console.warn("criterios: no se pudo avisar a Inngest que se canceló:", err));
}

/** Pide a Hugo que lea un proyecto de la biblioteca y proponga criterios para una línea. */
export async function aprenderDeDocumento(input: z.input<typeof aprenderSchema>): Promise<ResultadoCriterios> {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const { documento, linea } = aprenderSchema.parse(input);
  const doc = await buscarDocumento(documento);
  if (!doc) return { error: "El documento ya no está en la biblioteca." };
  if (!doc.ruta) return { error: "Hugo todavía no tiene el texto de este documento. Espera a que termine de leerlo." };

  for (const vencida of await vencerPropuestas(linea, limiteLectura())) await avisarCancelada(vencida);
  const id = await crearPropuesta({ linea, documento: doc.id, tituloDocumento: doc.titulo, solicitadoPor: usuario.id });
  if (!id) return { error: "Hugo ya está leyendo otro proyecto de esta línea. Espera a que termine." };
  try {
    await inngest.send(criteriosSolicitados.create({ propuestaId: id, linea }));
  } catch (error) {
    // Sin evento la propuesta quedaría en curso para siempre y bloquearía la línea.
    await marcarPropuestaFallida(id, error instanceof Error ? error.message : String(error));
    refresh();
    return { error: "No se pudo pedirle a Hugo que lea el proyecto. Vuelve a intentarlo." };
  }
  refresh();
  return { ok: true };
}

/** Detiene la lectura de un proyecto. Los criterios vigentes y la propuesta pendiente, si la hay, quedan igual. */
export async function detenerLectura(propuestaId: string) {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const id = z.uuid().parse(propuestaId);
  const detenida = await marcarPropuestaFallida(id, DETENIDO_POR_EL_EQUIPO);
  if (detenida) await avisarCancelada(id);
  refresh();
  return detenida ? undefined : { error: YA_NO_CORRE };
}

export async function aprobarPropuesta(input: z.input<typeof aprobarSchema>): Promise<ResultadoCriterios> {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const datos = aprobarSchema.parse(input);
  const resultado = await aprobar({ ...datos, revisadoPor: usuario.id });
  refresh();
  if (resultado === "no_pendiente") return { error: "Esta propuesta ya no está pendiente." };
  if (resultado === "desactualizada") {
    return { error: "Los criterios cambiaron después de esta propuesta. Pídele a Hugo que vuelva a leer el proyecto." };
  }
  return { ok: true };
}

export async function descartarPropuesta(id: string): Promise<ResultadoCriterios> {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const ok = await descartar(z.uuid().parse(id), usuario.id);
  refresh();
  return ok ? { ok: true } : { error: "Esta propuesta ya no está pendiente." };
}

export async function editarCriterios(input: z.input<typeof editarSchema>): Promise<ResultadoCriterios> {
  const usuario = await requireUser();
  exigirAdmin(usuario);
  const datos = editarSchema.parse(input);
  const ok = await editar({ ...datos, actualizadoPor: usuario.id });
  refresh();
  return ok ? { ok: true } : { error: "Alguien cambió estos criterios mientras editabas. Recarga y vuelve a intentarlo." };
}
