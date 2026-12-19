import { z } from "zod";
import { obtenerFormulacion } from "@/features/formulacion/data/obtener-formulacion";
import { respuestaFuente } from "@/features/formulacion/server/armar-pdf";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { requireUser } from "@/lib/auth";

/** La fuente LaTeX del documento técnico, para editarlo a mano. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/formulaciones/[formulacionId]/fuente">) {
  await requireUser();
  const { id, formulacionId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(formulacionId).success) {
    return new Response("Documento no encontrado", { status: 404 });
  }

  const [formulacion, proyecto] = await Promise.all([obtenerFormulacion(formulacionId, id), obtenerProyecto(id)]);
  if (!formulacion?.documento || !proyecto) return new Response("Documento no encontrado", { status: 404 });
  return respuestaFuente(proyecto, formulacion.documento, formulacion.datos, formulacion.createdAt);
}
