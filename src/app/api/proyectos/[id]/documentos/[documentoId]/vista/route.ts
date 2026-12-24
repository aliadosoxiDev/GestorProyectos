import { redirect } from "next/navigation";
import { z } from "zod";
import { obtenerDocumentoProyecto } from "@/features/expediente/data/obtener-documento-proyecto";
import { vistaDocumentoExpediente } from "@/features/expediente/server/vista-documento";
import { avisoVista } from "@/features/referencia/server/vista-original";
import { requireUser } from "@/lib/auth";

/** Sirve la vista previa de un documento del expediente dentro del visor modal. */
export async function GET(req: Request, ctx: RouteContext<"/api/proyectos/[id]/documentos/[documentoId]/vista">) {
  await requireUser();
  const { id, documentoId } = await ctx.params;
  // `?version=` abre una versión anterior, p. ej. la que leyó una evaluación. Sin él, la actual.
  const version = new URL(req.url).searchParams.get("version") ?? undefined;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(documentoId).success || (version && !z.uuid().safeParse(version).success)) {
    return avisoVista("Documento no encontrado.", 404);
  }

  const doc = await obtenerDocumentoProyecto(id, documentoId, version);
  if (!doc) return avisoVista("Documento no encontrado.", 404);

  const vista = await vistaDocumentoExpediente(doc);
  if ("redirigir" in vista) redirect(vista.redirigir);
  return vista.respuesta;
}
