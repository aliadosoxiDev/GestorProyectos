import "server-only";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";
import { armandoEnCorrida } from "./condicion-corrida";

/** Si esa corrida de Hugo sigue armando el presupuesto: nadie la detuvo ni se pidió otra. */
export async function armadoSigue({ proyectoId, corrida }: { proyectoId: string; corrida?: Date }) {
  const filas = await db.select({ id: presupuestos.id }).from(presupuestos).where(armandoEnCorrida(proyectoId, corrida));
  return filas.length > 0;
}
