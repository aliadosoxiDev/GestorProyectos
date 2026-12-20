import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { parametrosEvaluacion } from "@/db/schema";
import type { ModeloMga } from "@/db/schema/modelos-mga";

/** Los parámetros del DNP que eligió el modelo, para la tabla de la evaluación económica. Null si no eligió o no están cargados. */
export async function obtenerParametrosDelModelo(modelo: ModeloMga | null) {
  const codigo = modelo?.evaluacion?.parametros;
  if (!codigo) return null;
  const fila = await db.query.parametrosEvaluacion.findFirst({
    where: eq(parametrosEvaluacion.codigo, codigo),
    columns: { catalogos: true, piloto: true, codigo: true, nombre: true, tasaDescuento: true, rpcEstandar: true, fuente: true },
  });
  return fila ?? null;
}
