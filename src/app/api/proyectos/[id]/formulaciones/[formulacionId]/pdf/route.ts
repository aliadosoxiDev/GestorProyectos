import { redirect } from "next/navigation";
import { z } from "zod";
import { obtenerFormulacion } from "@/features/formulacion/data/obtener-formulacion";
import { requireUser } from "@/lib/auth";
import { crearUrlDeDescarga, crearUrlDeVista } from "@/lib/storage";

/** El PDF del documento técnico: se ve en el navegador o, con `?descargar`, se descarga. */
export async function GET(req: Request, ctx: RouteContext<"/api/proyectos/[id]/formulaciones/[formulacionId]/pdf">) {
  await requireUser();
  const { id, formulacionId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(formulacionId).success) {
    return new Response("Documento no encontrado", { status: 404 });
  }

  const formulacion = await obtenerFormulacion(formulacionId, id);
  if (!formulacion?.pdfPath) return new Response("Documento no encontrado", { status: 404 });

  const descargar = new URL(req.url).searchParams.has("descargar");
  redirect(
    descargar
      ? await crearUrlDeDescarga(formulacion.pdfPath, `Documento técnico ${formulacion.documento?.nombreCorto ?? ""}.pdf`.replace(/\s+\.pdf$/, ".pdf"))
      : await crearUrlDeVista(formulacion.pdfPath),
  );
}
