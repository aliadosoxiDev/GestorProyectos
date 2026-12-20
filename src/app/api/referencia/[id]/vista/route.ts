import { redirect } from "next/navigation";
import { buscarDocumento } from "@/features/referencia/server/indice";
import { avisoVista, vistaOriginal } from "@/features/referencia/server/vista-original";
import { respuestaVersionada } from "@/features/referencia/server/version-vista";
import { requireUser } from "@/lib/auth";

/** Muestra el original de un documento de la biblioteca de referencia dentro del visor de requisitos. */
export async function GET(req: Request, ctx: RouteContext<"/api/referencia/[id]/vista">) {
  await requireUser();
  const { id } = await ctx.params;
  const doc = await buscarDocumento(id);
  if (!doc) return avisoVista("Documento no encontrado.", 404);

  const vista = await vistaOriginal(doc);
  if ("redirigir" in vista) redirect(vista.redirigir);
  return respuestaVersionada(req, doc, vista.respuesta);
}
