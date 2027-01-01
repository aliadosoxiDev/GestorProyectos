import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { detenidasAlFinal } from "@/db/detenidas";
import { evaluaciones } from "@/db/schema";

/** Una evaluación entera, con cada requisito, sus comprobaciones y los documentos que leyó. Sin `evaluacionId`, la última del proyecto. */
export async function obtenerEvaluacion(proyectoId: string, evaluacionId?: string) {
  const fila = await db.query.evaluaciones.findFirst({
    where: and(eq(evaluaciones.proyectoId, proyectoId), evaluacionId ? eq(evaluaciones.id, evaluacionId) : undefined),
    orderBy: [detenidasAlFinal(evaluaciones), desc(evaluaciones.createdAt)],
    with: {
      resultados: { with: { requisito: { columns: { orden: true, descripcion: true, exigibleDesde: true, verificaCon: true, responsable: true } } } },
      versiones: { columns: { versionId: true, nombre: true, cobertura: true, leida: true }, with: { version: { columns: { documentoId: true } } } },
    },
  });
  return fila ?? null;
}

export type EvaluacionCompleta = NonNullable<Awaited<ReturnType<typeof obtenerEvaluacion>>>;
