"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { inngest } from "@/inngest/client";
import { formulacionEditada } from "@/inngest/events";
import { requireUser } from "@/lib/auth";
import { anotarErrorPdf } from "./data/anotar-error-pdf";
import { obtenerFormulacion } from "./data/obtener-formulacion";
import { registrarRevisionFormulacion } from "./data/registrar-revision-formulacion";
import { dictamenFavorable, dictamenVigente } from "./domain/estados";
import { rearmarPdfSchema, revisionFormulacionSchema, solicitudFormulacionSchema } from "./schemas";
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
 * Aprueba el documento o pide ajustes. Aprobarlo exige el dictamen favorable
 * de la edición vigente y no mueve el proyecto: declararlo listo para radicar
 * es otro paso (`features/radicacion`). Pedir ajustes lo deja rechazado y
 * lanza otra formulación que parte de él con el comentario como indicación.
 */
export async function revisarFormulacion(input: z.input<typeof revisionFormulacionSchema>) {
  const usuario = await requireUser();
  const datos = revisionFormulacionSchema.parse(input);

  const formulacion = await obtenerFormulacion(datos.formulacionId);
  if (!formulacion) throw new Error("Formulación no encontrada");
  if (datos.aprobada && (!dictamenVigente(formulacion) || formulacion.pdfDeEdicion !== formulacion.edicionesDocumento)) {
    refresh();
    return { error: "Revisa el dictamen y el PDF de la última edición antes de aprobar." };
  }
  if (datos.aprobada && !dictamenFavorable(formulacion)) {
    return { error: "El validador no dio el documento por bueno. Pide a Hugo los ajustes antes de aprobarlo." };
  }

  const registrada = await registrarRevisionFormulacion({
    formulacionId: formulacion.id,
    ...(datos.aprobada ? { aprobada: true, edicionRevisada: datos.edicionRevisada } : { aprobada: false }),
    comentario: datos.comentario || null,
    revisorId: usuario.id,
  });
  if (!registrada) {
    refresh();
    return { error: "El documento cambió o ya fue revisado. Revisa el PDF vigente antes de volver a decidir." };
  }

  if (!datos.aprobada && (await obtenerEstadoProyecto(formulacion.proyectoId)) === "en_formulacion") {
    await lanzarFormulacion({ proyectoId: formulacion.proyectoId, iniciadaPor: usuario.id, indicaciones: datos.comentario, basadaEn: formulacion.id });
  }
  refresh();
}

/** Vuelve a armar el PDF después de que falló con un cambio de Hugo en su sitio. */
export async function rearmarPdfFormulacion(input: z.input<typeof rearmarPdfSchema>) {
  await requireUser();
  const { proyectoId, formulacionId } = rearmarPdfSchema.parse(input);
  const formulacion = await obtenerFormulacion(formulacionId, proyectoId);
  if (formulacion?.estado !== "esperando_revision") throw new Error("El documento ya no está esperando revisión");
  if (dictamenVigente(formulacion) && formulacion.pdfDeEdicion === formulacion.edicionesDocumento) return;
  await anotarErrorPdf({ formulacionId, edicion: formulacion.edicionesDocumento, error: null });
  await inngest.send(formulacionEditada.create({ formulacionId }));
  refresh();
}
