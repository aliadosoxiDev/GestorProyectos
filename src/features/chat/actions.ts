"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { detenerRespuesta as detener } from "./data/respuesta-detenida";
import { eliminarConversacion as borrarConversacion } from "./data/eliminar-conversacion";
import { listarConversaciones as consultarConversaciones } from "./data/listar-conversaciones";
import { obtenerConversacion } from "./data/obtener-conversacion";
import type { ConversacionInicial, ResumenConversacion } from "./types";

/**
 * El historial de Hugo. Cada acción vuelve a validar la sesión y los ids, y
 * las consultas filtran por la persona: nadie ve ni borra conversaciones ajenas.
 * `proyectoId` null es el chat de cartera de la página de inicio.
 */

const ambitoSchema = z.uuid().nullable();

export async function listarConversaciones(proyectoId: string | null): Promise<ResumenConversacion[]> {
  const usuario = await requireUser();
  const id = ambitoSchema.parse(proyectoId);
  const filas = await consultarConversaciones(id, usuario.id);
  return filas.map((f) => ({ id: f.id, titulo: f.titulo ?? "Conversación sin título", actualizada: f.updatedAt }));
}

export async function abrirConversacion(proyectoId: string | null, conversacionId: string): Promise<ConversacionInicial> {
  const usuario = await requireUser();
  const conversacion = await obtenerConversacion(
    z.uuid().parse(conversacionId),
    ambitoSchema.parse(proyectoId),
    usuario.id,
  );
  if (!conversacion) throw new Error("Conversación no encontrada");
  return conversacion;
}

export async function eliminarConversacion(conversacionId: string) {
  const usuario = await requireUser();
  if (!(await borrarConversacion(z.uuid().parse(conversacionId), usuario.id))) {
    throw new Error("Conversación no encontrada");
  }
}

const detenerSchema = z.object({ conversacionId: z.uuid(), preguntaId: z.string().min(1).max(100) });

/**
 * Detiene la respuesta que Hugo está escribiendo en el chat de cartera. Cerrar
 * la conexión no basta: el servidor termina la respuesta aunque el navegador
 * se vaya. Devuelve `sin_pregunta` si la pregunta todavía no se guarda.
 */
export async function detenerRespuestaCartera(input: z.input<typeof detenerSchema>) {
  const usuario = await requireUser();
  return detener({ ...detenerSchema.parse(input), usuarioId: usuario.id });
}
