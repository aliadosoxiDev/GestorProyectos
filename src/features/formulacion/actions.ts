"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { requireUser } from "@/lib/auth";
import { obtenerFormulacion } from "./data/obtener-formulacion";
import { registrarRevisionFormulacion } from "./data/registrar-revision-formulacion";
import { revisionFormulacionSchema, solicitudFormulacionSchema } from "./schemas";
import { lanzarFormulacion, redactarDocumento } from "./server/lanzar-formulacion";

/** La formulación corre en Inngest: estas acciones solo registran y disparan el evento. */

/**
 * Pide a Hugo que redacte el documento técnico. Solo en formulación y si no
 * hay otra corriendo. Si ya hay un documento, el nuevo parte de él.
 */
export async function solicitarFormulacion(input: z.input<typeof solicitudFormulacionSchema>) {
  const usuario = await requireUser();
  const { proyectoId, indicaciones } = solicitudFormulacionSchema.parse(input);
  await redactarDocumento({ proyectoId, iniciadaPor: usuario.id, indicaciones: indicaciones || null });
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
    await lanzarFormulacion({ proyectoId: formulacion.proyectoId, iniciadaPor: usuario.id, indicaciones: datos.comentario, basadaEn: formulacion.id });
  }
  refresh();
}
