import { z } from "zod";
import { obtenerDetalleRequisitos } from "@/features/evaluaciones/data/obtener-detalle-requisitos";
import { evaluacionEnProceso } from "@/features/evaluaciones/domain/estados";
import { resultadosEnEtapa } from "@/features/evaluaciones/domain/exigencia";
import { esFiltroRequisitos } from "@/features/evaluaciones/domain/filtro-requisitos";
import { esFormatoDetalle, generarDetalle, respuestaDetalle } from "@/features/evaluaciones/server/exportar-detalle";
import { requireUser } from "@/lib/auth";

/** El detalle por requisito de la última evaluación en Excel, PDF o Word (`?formato=`), con el filtro de la tabla (`?filtro=`). */
export async function GET(req: Request, ctx: RouteContext<"/api/proyectos/[id]/evaluacion/detalle">) {
  await requireUser();
  const { id } = await ctx.params;
  const parametros = new URL(req.url).searchParams;
  const formato = parametros.get("formato");
  const filtro = parametros.get("filtro") ?? "todos";
  if (!z.uuid().safeParse(id).success || !esFormatoDetalle(formato) || !esFiltroRequisitos(filtro)) {
    return new Response("Archivo no encontrado.", { status: 404 });
  }

  const detalle = await obtenerDetalleRequisitos(id);
  const evaluacion = detalle?.evaluacion;
  if (!detalle || !evaluacion || evaluacionEnProceso(evaluacion.estado) || evaluacion.estado === "fallida") {
    return new Response("Todavía no hay resultados que descargar.", { status: 404 });
  }

  let generado: Awaited<ReturnType<typeof generarDetalle>>;
  try {
    generado = await generarDetalle(
      formato,
      {
        proyecto: detalle.nombre,
        fecha: evaluacion.createdAt,
        filtro,
        resultados: resultadosEnEtapa(
          [...evaluacion.resultados].sort((a, b) => a.requisito.orden - b.requisito.orden),
          detalle.contexto,
        ),
      },
      req.signal,
    );
  } catch (e) {
    console.error(`evaluaciones: no se pudo generar el detalle en ${formato}:`, e);
    return new Response("No se pudo generar el archivo. Intenta de nuevo.", { status: 500 });
  }

  return respuestaDetalle(formato, generado);
}
