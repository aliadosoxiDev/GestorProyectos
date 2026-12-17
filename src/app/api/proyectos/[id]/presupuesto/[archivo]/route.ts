import { z } from "zod";
import { esArchivoPresupuesto } from "@/features/presupuesto/domain/archivos";
import { obtenerPresupuesto } from "@/features/presupuesto/data/obtener-presupuesto";
import { motivoPorEstimados } from "@/features/presupuesto/domain/estimados";
import { generarArchivoPresupuesto, respuestaArchivo } from "@/features/presupuesto/server/generar-archivo";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { requireUser } from "@/lib/auth";

/** El presupuesto, el cronograma o el certificado de precios, generados con lo último que se guardó. */
export async function GET(_req: Request, ctx: RouteContext<"/api/proyectos/[id]/presupuesto/[archivo]">) {
  await requireUser();
  const { id, archivo } = await ctx.params;
  if (!z.uuid().safeParse(id).success || !esArchivoPresupuesto(archivo)) return new Response("Archivo no encontrado.", { status: 404 });

  const [proyecto, fila] = await Promise.all([obtenerProyecto(id), obtenerPresupuesto(id)]);
  if (!proyecto || !fila) return new Response("Archivo no encontrado.", { status: 404 });

  // El certificado firma los precios: no sale con estimados de Hugo sin confirmar.
  const motivo = archivo === "certificado" ? motivoPorEstimados(fila.presupuesto, "generar el certificado de precios") : null;
  if (motivo) return new Response(motivo, { status: 409 });

  let generado: Awaited<ReturnType<typeof generarArchivoPresupuesto>>;
  try {
    generado = await generarArchivoPresupuesto(archivo, proyecto, fila);
  } catch (e) {
    console.error(`presupuesto: no se pudo generar ${archivo}:`, e);
    return new Response("No se pudo generar el archivo. Intenta de nuevo.", { status: 500 });
  }
  if (!generado) return new Response("Todavía no hay nada que descargar.", { status: 404 });
  return respuestaArchivo(archivo, generado);
}
