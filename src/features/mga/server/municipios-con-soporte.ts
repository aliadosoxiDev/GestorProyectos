import "server-only";
import type { Modalidad } from "@/db/schema";
import { municipiosDelProyecto, type Cobertura } from "@/features/catalogos/territorios";
import { expedienteMga } from "../data/expediente-mga";
import { obtenerModeloMga } from "../data/obtener-modelo-mga";
import { municipiosSustentados } from "../domain/evidencia";

/** Los municipios con soporte vigente de la afectación. Solo se consulta en Reconstrucción. */
export async function municipiosConSoporte(proyecto: Cobertura & { id: string; modalidad: Modalidad | null }): Promise<string[]> {
  if (proyecto.modalidad !== "oxi_reconstruccion") return [];
  const [fila, soportes] = await Promise.all([obtenerModeloMga(proyecto.id), expedienteMga(proyecto.id)]);
  return fila ? municipiosSustentados(fila.modelo, soportes, municipiosDelProyecto(proyecto)) : [];
}
