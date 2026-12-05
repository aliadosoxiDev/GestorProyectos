import { redirect } from "next/navigation";
import { z } from "zod";
import { obtenerDocumentoProyecto } from "@/features/proyectos/data/obtener-documento-proyecto";
import { urlDescargaDocumento } from "@/features/proyectos/server/vista-documento";
import { requireUser } from "@/lib/auth";

/** Descarga el archivo original de un documento del expediente. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/documentos/[documentoId]">) {
  await requireUser();
  const { id, documentoId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(documentoId).success) {
    return new Response("Documento no encontrado.", { status: 404 });
  }

  const doc = await obtenerDocumentoProyecto(id, documentoId);
  if (!doc) return new Response("Documento no encontrado.", { status: 404 });

  let url: string;
  try {
    url = await urlDescargaDocumento(doc);
  } catch (e) {
    console.error("proyectos: no se pudo preparar la descarga del documento:", e);
    return new Response("No se pudo descargar el archivo. Intenta de nuevo.", { status: 500 });
  }
  redirect(url);
}
