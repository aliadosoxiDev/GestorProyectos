"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { eliminarConversacion as borrarConversacion } from "./data/eliminar-conversacion";
import { listarConversaciones as consultarConversaciones } from "./data/listar-conversaciones";
import { obtenerConversacion } from "./data/obtener-conversacion";
import type { ConversacionInicial, ResumenConversacion } from "./types";

/**
 * El historial de oxIA. Cada acción vuelve a validar la sesión y los ids, y
 * las consultas filtran por la persona: nadie ve ni borra conversaciones ajenas.
 */

export async function listarConversaciones(proyectoId: string): Promise<ResumenConversacion[]> {
  const usuario = await requireUser();
  const id = z.uuid().parse(proyectoId);
  const filas = await consultarConversaciones(id, usuario.id);
  return filas.map((f) => ({ id: f.id, titulo: f.titulo ?? "Conversación sin título", actualizada: f.updatedAt }));
}

export async function abrirConversacion(proyectoId: string, conversacionId: string): Promise<ConversacionInicial> {
  const usuario = await requireUser();
  const conversacion = await obtenerConversacion(
    z.uuid().parse(conversacionId),
    z.uuid().parse(proyectoId),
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
