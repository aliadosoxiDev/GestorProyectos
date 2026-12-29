import "server-only";
import { alcanceConfirmado, type AlcanceConfirmado } from "../domain/confirmado";
import { listarCambiosAlcance } from "./listar-cambios-alcance";
import { obtenerAlcance } from "./obtener-alcance";

/** El alcance que confirmó el equipo, listo para escribir y revisar los documentos del proyecto. Null si no hay. */
export async function obtenerAlcanceConfirmado(proyectoId: string): Promise<AlcanceConfirmado | null> {
  const [alcance, cambios] = await Promise.all([obtenerAlcance(proyectoId), listarCambiosAlcance(proyectoId)]);
  return alcance && alcanceConfirmado({ activos: alcance.activos, revision: alcance.revision, municipios: alcance.proyecto.municipios }, cambios);
}
