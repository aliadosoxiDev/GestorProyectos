"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { inngest } from "@/inngest/client";
import { formulacionSolicitada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { crearFormulacion } from "./data/crear-formulacion";
import { marcarFormulacionFallida } from "./data/marcar-formulacion-fallida";
import { obtenerFormulacion } from "./data/obtener-formulacion";
import { obtenerUltimaFormulacion } from "./data/obtener-ultima-formulacion";
import { registrarRevisionFormulacion } from "./data/registrar-revision-formulacion";
import { formulacionEnProceso, limiteVencimiento } from "./estados";
import { revisionFormulacionSchema, solicitudFormulacionSchema } from "./schemas";

/** La formulación corre en Inngest: estas acciones solo registran y disparan el evento. */

async function lanzar(valores: { proyectoId: string; iniciadaPor: string; indicaciones: string | null; basadaEn: string | null }) {
  const formulacion = await crearFormulacion(valores);
  if (!formulacion) throw new Error("Hugo ya está redactando el documento de este proyecto");
  try {
    await inngest.send(formulacionSolicitada.create({ formulacionId: formulacion.id, proyectoId: valores.proyectoId }));
  } catch (err) {
    await marcarFormulacionFallida({
      formulacionId: formulacion.id,
      error: err instanceof Error ? err.message : "No se pudo encolar la formulación",
    });
    throw err;
  }
}

/**
 * Pide a Hugo que redacte el documento técnico. Solo en formulación y si no
 * hay otra corriendo. Si ya hay un documento, el nuevo parte de él.
 */
export async function solicitarFormulacion(input: z.input<typeof solicitudFormulacionSchema>) {
  const usuario = await requireUser();
  const { proyectoId, indicaciones } = solicitudFormulacionSchema.parse(input);

  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) throw new Error("Proyecto no encontrado");
  if (estado !== "en_formulacion") throw new Error("Solo se redacta el documento de un proyecto en formulación");

  const ultima = await obtenerUltimaFormulacion(proyectoId);
  if (ultima && formulacionEnProceso(ultima.estado)) {
    // Una corrida cancelada o perdida en Inngest deja la formulación en proceso y el índice
    // único no dejaría lanzar otra: si no avanza hace rato, se da por vencida.
    const vencida = await marcarFormulacionFallida({
      formulacionId: ultima.id,
      error: "Hugo dejó de avanzar y se dio por vencida.",
      sinAvanzarDesde: limiteVencimiento(),
    });
    if (!vencida) throw new Error("Hugo ya está redactando el documento de este proyecto");
  }

  await lanzar({ proyectoId, iniciadaPor: usuario.id, indicaciones: indicaciones || null, basadaEn: ultima?.documento ? ultima.id : null });
  refresh();
}

/**
 * Aprueba el documento o pide ajustes. Aprobarlo deja el proyecto listo para
 * radicar. Pedir ajustes lo deja rechazado y lanza otra formulación que parte
 * de él con el comentario como indicación.
 */
export async function revisarFormulacion(input: z.input<typeof revisionFormulacionSchema>) {
  const usuario = await requireUser();
  const datos = revisionFormulacionSchema.parse(input);

  const formulacion = await obtenerFormulacion(datos.formulacionId);
  if (!formulacion) throw new Error("Formulación no encontrada");

  const registrada = await registrarRevisionFormulacion({
    formulacionId: formulacion.id,
    aprobada: datos.aprobada,
    comentario: datos.comentario || null,
    revisorId: usuario.id,
  });
  if (!registrada) throw new Error("El documento ya no está esperando revisión");

  if (!datos.aprobada && (await obtenerEstadoProyecto(formulacion.proyectoId)) === "en_formulacion") {
    await lanzar({ proyectoId: formulacion.proyectoId, iniciadaPor: usuario.id, indicaciones: datos.comentario, basadaEn: formulacion.id });
  }
  refresh();
}
