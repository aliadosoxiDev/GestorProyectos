import "server-only";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import { alcanceParaPresupuesto, type AlcancePresupuesto } from "../domain/alcance-presupuesto";

/** Las cantidades del alcance que confirmó el equipo. Null si no hay. */
export async function obtenerAlcancePresupuesto(proyectoId: string): Promise<AlcancePresupuesto | null> {
  const [alcance, cambios] = await Promise.all([obtenerAlcance(proyectoId), listarCambiosAlcance(proyectoId)]);
  return alcance && alcanceParaPresupuesto(alcance.activos, cambios);
}
