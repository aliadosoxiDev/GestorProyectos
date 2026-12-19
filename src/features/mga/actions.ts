"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { armarModeloMga } from "./server/armar-modelo-mga";

const actualizarSchema = z.object({ proyectoId: z.uuid() });

/**
 * Vuelve a armar el modelo MGA con la idea aprobada, los árboles de la
 * formulación y el presupuesto vigentes. Conserva los ids y lo que una persona
 * fijó con fuente o confirmado.
 */
export async function actualizarModeloMga(input: z.input<typeof actualizarSchema>): Promise<{ error: string } | null> {
  await requireUser();
  const { proyectoId } = actualizarSchema.parse(input);
  const version = await armarModeloMga(proyectoId);
  refresh();
  return version === null ? { error: "Todavía no hay idea aprobada, documento técnico ni presupuesto de donde armarlo." } : null;
}
