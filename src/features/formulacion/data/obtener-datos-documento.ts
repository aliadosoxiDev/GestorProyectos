import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { modelosMga, presupuestos, type DatosDocumento } from "@/db/schema";
import { obtenerParametrosDelModelo } from "./obtener-parametros-del-modelo";

/** El modelo MGA, el presupuesto, el cronograma y los parámetros del DNP vigentes del proyecto: con ellos se resuelve el documento técnico. */
export async function obtenerDatosDocumento(proyectoId: string): Promise<DatosDocumento> {
  const [modelo, presupuesto] = await Promise.all([
    db.query.modelosMga.findFirst({ where: eq(modelosMga.proyectoId, proyectoId), columns: { modelo: true } }),
    db.query.presupuestos.findFirst({ where: eq(presupuestos.proyectoId, proyectoId), columns: { presupuesto: true, cronograma: true } }),
  ]);
  // Mientras Hugo arma por primera vez la fila existe sin presupuesto.
  return {
    modelo: modelo?.modelo ?? null,
    presupuesto: presupuesto?.presupuesto ?? null,
    cronograma: presupuesto?.presupuesto ? presupuesto.cronograma : null,
    parametros: await obtenerParametrosDelModelo(modelo?.modelo ?? null),
  };
}
