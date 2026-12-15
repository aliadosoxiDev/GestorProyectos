import { buscarDocumento } from "@/features/referencia/server/indice";
import { miniaturaOriginal } from "@/features/referencia/server/miniatura-original";
import { avisoVista } from "@/features/referencia/server/vista-original";
import { requireUser } from "@/lib/auth";

/** Vista previa en miniatura del documento para la cuadrícula estilo Drive de la biblioteca. */
export async function GET(_req: Request, ctx: RouteContext<"/api/referencia/[id]/miniatura">) {
  await requireUser();
  const { id } = await ctx.params;
  const doc = await buscarDocumento(id);
  if (!doc) return avisoVista("Documento no encontrado.", 404);

  return miniaturaOriginal(doc);
}
