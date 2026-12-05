import { redirect } from "next/navigation";
import { documentoPorId } from "@/features/referencia/server/referencia";
import { avisoVista, vistaOriginal } from "@/features/referencia/server/vista-original";
import { requireUser } from "@/lib/auth";

/** Muestra el original de un documento de la biblioteca de referencia dentro del visor de requisitos. */
export async function GET(_req: Request, ctx: RouteContext<"/api/referencia/[id]/vista">) {
  await requireUser();
  const { id } = await ctx.params;
  const doc = documentoPorId(id);
  if (!doc) return avisoVista("Documento no encontrado.", 404);

  const vista = await vistaOriginal(doc);
  if ("redirigir" in vista) redirect(vista.redirigir);
  return vista.respuesta;
}
