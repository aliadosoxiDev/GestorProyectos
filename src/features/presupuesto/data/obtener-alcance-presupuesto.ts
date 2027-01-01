import "server-only";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import { alcanceParaPresupuesto, type AlcancePresupuesto } from "../domain/alcance-presupuesto";

/** Las cantidades del alcance que confirmó el equipo. Null si no hay. */
export async function obtenerAlcancePresupuesto(proyectoId: string): Promise<AlcancePresupuesto | null> {
  return (await alcanceConRevision(proyectoId)).alcance;
}

export async function alcanceConRevision(proyectoId: string) {
  const [alcance, cambios] = await Promise.all([obtenerAlcance(proyectoId), listarCambiosAlcance(proyectoId)]);
  return { revision: alcance?.revision ?? 0, alcance: alcance && alcanceParaPresupuesto(alcance.activos, cambios) };
}
