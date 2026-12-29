import { z } from "zod";
import { obtenerMarcaCambios } from "@/features/proyectos/data/obtener-marca-cambios";
import { requireUser } from "@/lib/auth";

/** La marca de cambios del proyecto, para que la pantalla abierta sepa si tiene que refrescarse. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/cambios">) {
  await requireUser();
  const { id } = await ctx.params;
  const marca = z.uuid().safeParse(id).success ? await obtenerMarcaCambios(id) : null;
  if (marca === null) return new Response("Proyecto no encontrado.", { status: 404 });
  return Response.json({ marca }, { headers: { "Cache-Control": "no-store" } });
}
