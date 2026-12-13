import "server-only";
import { catalogoDe } from "@/features/catalogos/clasificacion";
import { obtenerClasificacion } from "@/features/proyectos/data/obtener-clasificacion";
import { inngest } from "@/inngest/client";
import { presupuestoSolicitado } from "@/inngest/events";
import { marcarFallido } from "../data/marcar-fallido";
import { solicitarArmado } from "../data/solicitar-armado";

/** Por qué no se puede armar el presupuesto ahora, o null si se puede. */
export async function motivoParaNoArmar(proyectoId: string): Promise<string | null> {
  const proyecto = await obtenerClasificacion(proyectoId);
  if (!proyecto) return "Proyecto no encontrado";
  if (proyecto.estado === "ideacion" || !catalogoDe(proyecto)) {
    return "El proyecto está en ideación: pásalo a estructuración y completa la clasificación normativa antes de armar el presupuesto.";
  }
  return null;
}

/**
 * Pide a Hugo que arme el presupuesto. Queda en armando antes de pedirlo: la
 * página lo muestra al refrescar y un segundo pedido no encola otra corrida.
 */
export async function lanzarArmado(proyectoId: string) {
  const motivo = await motivoParaNoArmar(proyectoId);
  if (motivo) throw new Error(motivo);
  if (!(await solicitarArmado(proyectoId))) {
    throw new Error("Hugo ya está armando el presupuesto de este proyecto.");
  }
  try {
    await inngest.send(presupuestoSolicitado.create({ proyectoId }));
  } catch (err) {
    await marcarFallido({ proyectoId, error: "No se pudo pedir a Hugo que lo arme." });
    throw err;
  }
}
