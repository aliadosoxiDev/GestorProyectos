import { redirect } from "next/navigation";
import { z } from "zod";
import { archivosDelPaquete } from "@/features/certificados/data/archivos-del-paquete";
import { urlZipPaquete } from "@/features/certificados/server/zip-paquete";
import { requireUser } from "@/lib/auth";

/** El paquete de certificados en un zip, numerado y en carpetas como se envía a la entidad. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/certificados/paquete">) {
  await requireUser();
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Paquete no encontrado.", { status: 404 });

  const paquete = await archivosDelPaquete(id);
  if (!paquete) return new Response("Paquete no encontrado.", { status: 404 });

  if (paquete.impedimentos.length) return new Response(paquete.impedimentos.join("\n"), { status: 409 });

  let url: string | null;
  try {
    url = await urlZipPaquete(id, paquete);
  } catch (e) {
    console.error("certificados: no se pudo armar el zip del paquete:", e);
    return new Response("No se pudo armar el paquete. Intenta de nuevo.", { status: 500 });
  }
  if (!url) return new Response("Todavía no hay documentos en el paquete.", { status: 404 });
  redirect(url);
}
