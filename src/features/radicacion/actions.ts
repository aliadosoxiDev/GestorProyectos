"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { cambiarEstadoProyecto } from "@/features/proyectos/data/cambiar-estado-proyecto";
import { requireUser } from "@/lib/auth";
import { obtenerInsumosRadicacion } from "./data/obtener-insumos-radicacion";
import { motivoParaNoDeclararListo, revisarRadicacion } from "./domain/controles";

const declararListoSchema = z.object({ proyectoId: z.uuid() });

/**
 * Una persona declara el proyecto listo para radicar. Solo desde formulación
 * y si pasa todos los controles de radicación: aprobar el documento técnico
 * ya no basta.
 */
export async function declararListoParaRadicar(input: z.input<typeof declararListoSchema>): Promise<{ error: string } | null> {
  await requireUser();
  const { proyectoId } = declararListoSchema.parse(input);

  const insumos = await obtenerInsumosRadicacion(proyectoId);
  if (!insumos) return { error: "El proyecto ya no existe." };
  if (insumos.estado !== "en_formulacion") {
    refresh();
    return { error: "Solo se declara listo un proyecto en formulación." };
  }
  const motivo = motivoParaNoDeclararListo(revisarRadicacion(insumos));
  if (motivo) {
    refresh();
    return { error: motivo };
  }

  const movido = await cambiarEstadoProyecto(proyectoId, "en_formulacion", "listo", null);
  refresh();
  return movido ? null : { error: "El proyecto cambió de estado mientras tanto." };
}
