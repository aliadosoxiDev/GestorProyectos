"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { declararListo } from "./server/declarar-listo";

const declararListoSchema = z.object({ proyectoId: z.uuid() });

/**
 * Una persona declara el proyecto listo para radicar. Solo desde formulación
 * y si pasa todos los controles de radicación: aprobar el documento técnico
 * ya no basta.
 */
export async function declararListoParaRadicar(input: z.input<typeof declararListoSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId } = declararListoSchema.parse(input);
  const motivo = await declararListo(proyectoId, usuario.id);
  refresh();
  return motivo ? { error: motivo } : null;
}
