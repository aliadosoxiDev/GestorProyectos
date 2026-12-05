import { redirect } from "next/navigation";
import { z } from "zod";
import { obtenerDocumentoProyecto } from "@/features/proyectos/data/obtener-documento-proyecto";
import { vistaDocumentoExpediente } from "@/features/proyectos/server/vista-documento";
import { avisoVista } from "@/features/referencia/server/vista-original";
import { requireUser } from "@/lib/auth";

/** Sirve la vista previa de un documento del expediente dentro del visor modal. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/documentos/[documentoId]/vista">) {
  await requireUser();
  const { id, documentoId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(documentoId).success) {
    return avisoVista("Documento no encontrado.", 404);
  }

  const doc = await obtenerDocumentoProyecto(id, documentoId);
  if (!doc) return avisoVista("Documento no encontrado.", 404);

  const vista = await vistaDocumentoExpediente(doc);
  if ("redirigir" in vista) redirect(vista.redirigir);
  return vista.respuesta;
}
