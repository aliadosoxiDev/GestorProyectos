import "server-only";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { parametrosEvaluacion } from "@/db/schema";

/** Los parámetros del DNP cargados, del más reciente al más antiguo. */
export function listarParametrosEvaluacion() {
  return db
    .select({
      catalogos: parametrosEvaluacion.catalogos,
      piloto: parametrosEvaluacion.piloto,
      codigo: parametrosEvaluacion.codigo,
      nombre: parametrosEvaluacion.nombre,
      tasaDescuento: parametrosEvaluacion.tasaDescuento,
      rpcEstandar: parametrosEvaluacion.rpcEstandar,
      fuente: parametrosEvaluacion.fuente,
      vigenteDesde: parametrosEvaluacion.vigenteDesde,
      vigenteHasta: parametrosEvaluacion.vigenteHasta,
    })
    .from(parametrosEvaluacion)
    .orderBy(desc(parametrosEvaluacion.vigenteDesde));
}

export type ParametrosCargados = Awaited<ReturnType<typeof listarParametrosEvaluacion>>[number];
