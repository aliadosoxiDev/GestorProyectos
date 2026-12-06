import { redirect } from "next/navigation";
import { urlOriginal } from "@/features/referencia/server/descarga-original";
import { buscarDocumento } from "@/features/referencia/server/indice";
import { requireUser } from "@/lib/auth";

/** Descarga el archivo original de un documento de la biblioteca de referencia. */
export async function GET(_req: Request, ctx: RouteContext<"/api/referencia/[id]">) {
  await requireUser();
  const { id } = await ctx.params;
  const doc = await buscarDocumento(id);
  if (!doc) return new Response("Documento no encontrado.", { status: 404 });

  let url: string;
  try {
    url = await urlOriginal(doc);
  } catch (e) {
    console.error("referencia: no se pudo preparar la descarga del original:", e);
    return new Response("El archivo original todavía no está disponible.", { status: 404 });
  }
  redirect(url);
}
