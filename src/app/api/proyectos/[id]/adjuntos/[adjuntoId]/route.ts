import { redirect } from "next/navigation";
import { z } from "zod";
import { obtenerAdjunto } from "@/features/agentes/data/obtener-adjunto";
import { requireUser } from "@/lib/auth";
import { crearUrlDeDescarga } from "@/lib/storage";

/** Descarga un archivo que se adjuntó a un chat del proyecto, fuera del expediente. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/adjuntos/[adjuntoId]">) {
  await requireUser();
  const { id, adjuntoId } = await ctx.params;
  const valido = z.uuid().safeParse(id).success && z.uuid().safeParse(adjuntoId).success;
  const adjunto = valido ? await obtenerAdjunto(id, adjuntoId) : null;
  if (!adjunto) return new Response("Archivo no encontrado.", { status: 404 });

  let url: string;
  try {
    url = await crearUrlDeDescarga(adjunto.storagePath, adjunto.nombre);
  } catch (e) {
    console.error("adjuntos: no se pudo preparar la descarga:", e);
    return new Response("No se pudo descargar el archivo. Intenta de nuevo.", { status: 500 });
  }
  redirect(url);
}
