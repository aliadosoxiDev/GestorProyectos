import "server-only";
import { listarCambiosAlcance } from "@/features/alcance/data/listar-cambios-alcance";
import { obtenerAlcance } from "@/features/alcance/data/obtener-alcance";
import { alcanceParaIdea, type AlcanceIdea } from "../domain/alcance-idea";

/** El alcance que confirmó el equipo, listo para idear y validar. Null si no hay. */
export async function obtenerAlcanceIdea(proyectoId: string): Promise<AlcanceIdea | null> {
  const [alcance, cambios] = await Promise.all([obtenerAlcance(proyectoId), listarCambiosAlcance(proyectoId)]);
  return alcance && alcanceParaIdea({ activos: alcance.activos, revision: alcance.revision, municipios: alcance.proyecto.municipios }, cambios);
}
