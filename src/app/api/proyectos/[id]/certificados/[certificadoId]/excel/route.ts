import { z } from "zod";
import { obtenerCotizacion } from "@/features/certificados/data/obtener-cotizacion";
import { libroCotizacion } from "@/features/certificados/domain/libro-cotizacion";
import { respuestaExcelCotizacion } from "@/features/certificados/server/excel-cotizacion";
import { requireUser } from "@/lib/auth";

/** El Excel que llena el proveedor, armado con la solicitud de cotización vigente. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/certificados/[certificadoId]/excel">) {
  await requireUser();
  const { id, certificadoId } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(certificadoId).success) return new Response("Solicitud no encontrada.", { status: 404 });

  const cotizacion = await obtenerCotizacion(id, certificadoId);
  if (!cotizacion) return new Response("Solicitud no encontrada.", { status: 404 });

  const libro = libroCotizacion(cotizacion);
  if (!libro) return new Response("Esta solicitud no trae un cuadro de cotización. Vuelve a redactarla para tener el Excel.", { status: 409 });

  try {
    return await respuestaExcelCotizacion(libro, cotizacion.ambito);
  } catch (e) {
    console.error("certificados: no se pudo armar el Excel de la cotización:", e);
    return new Response("No se pudo armar el Excel. Intenta de nuevo.", { status: 500 });
  }
}
