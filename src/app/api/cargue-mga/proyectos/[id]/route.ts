import { z } from "zod";
import { obtenerInsumosCargue } from "@/features/cargue-mga/data/obtener-insumos-cargue";
import { armarCargue } from "@/features/cargue-mga/domain/cargue";
import { requireUser } from "@/lib/auth";

/** Lo que la extensión puede llenar de un proyecto en la MGA Web y lo que le falta. Solo lee. */
export async function GET(_req: Request, ctx: RouteContext<"/api/cargue-mga/proyectos/[id]">) {
  await requireUser();
  const { id } = await ctx.params;
  const insumos = z.uuid().safeParse(id).success ? await obtenerInsumosCargue(id) : null;
  if (!insumos) return new Response("Proyecto no encontrado.", { status: 404 });
  return Response.json(armarCargue(insumos), { headers: { "Cache-Control": "no-store" } });
}
