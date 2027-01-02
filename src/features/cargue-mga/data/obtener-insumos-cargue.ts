import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { modelosMga, presupuestos, proyectos } from "@/db/schema";
import type { InsumosCargue } from "../domain/cargue";

/** La ficha del proyecto con su modelo MGA y su presupuesto, leídos en una sola consulta para no mezclar dos momentos. Null si no existe. */
export async function obtenerInsumosCargue(proyectoId: string): Promise<InsumosCargue | null> {
  const [fila] = await db
    .select({
      id: proyectos.id,
      nombre: proyectos.nombre,
      departamento: proyectos.departamento,
      municipios: proyectos.municipios,
      otrosTerritorios: proyectos.otrosTerritorios,
      modelo: modelosMga.modelo,
      versionModelo: modelosMga.version,
      presupuesto: presupuestos.presupuesto,
      cronograma: presupuestos.cronograma,
      versionPresupuesto: presupuestos.version,
    })
    .from(proyectos)
    .leftJoin(modelosMga, eq(modelosMga.proyectoId, proyectos.id))
    .leftJoin(presupuestos, eq(presupuestos.proyectoId, proyectos.id))
    .where(eq(proyectos.id, proyectoId));
  if (!fila) return null;
  const { id, nombre, departamento, municipios, otrosTerritorios } = fila;
  return {
    proyecto: { id, nombre, departamento, municipios, otrosTerritorios },
    modelo: fila.modelo && fila.versionModelo !== null ? { modelo: fila.modelo, version: fila.versionModelo } : null,
    presupuesto: fila.versionPresupuesto !== null ? { presupuesto: fila.presupuesto, cronograma: fila.cronograma, version: fila.versionPresupuesto } : null,
  };
}
