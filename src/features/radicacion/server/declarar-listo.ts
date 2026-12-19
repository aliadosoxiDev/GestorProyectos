import "server-only";
import { fotografiarModeloMga } from "@/features/mga/server/armar-modelo-mga";
import { cambiarEstadoProyecto } from "@/features/proyectos/data/cambiar-estado-proyecto";
import { obtenerInsumosRadicacion } from "../data/obtener-insumos-radicacion";
import { motivoParaNoDeclararListo, revisarRadicacion } from "../domain/controles";

/** Por qué no se puede declarar listo el proyecto ahora, o null si se puede. Revisa los controles con lo guardado. */
export async function motivoParaNoDeclararListoAhora(proyectoId: string): Promise<string | null> {
  const insumos = await obtenerInsumosRadicacion(proyectoId);
  if (!insumos) return "El proyecto ya no existe.";
  if (insumos.estado !== "en_formulacion") return "Solo se declara listo un proyecto en formulación.";
  return motivoParaNoDeclararListo(revisarRadicacion(insumos));
}

/**
 * Una persona declara el proyecto listo para radicar: desde el botón de los
 * controles o confirmando la propuesta de Hugo en el hilo. Solo desde
 * formulación y si pasa todos los controles. Al moverlo guarda una foto del
 * modelo MGA con `responsable` como autor. Devuelve el motivo si no se pudo.
 */
export async function declararListo(proyectoId: string, responsable: string | null): Promise<string | null> {
  const motivo = await motivoParaNoDeclararListoAhora(proyectoId);
  if (motivo) return motivo;
  const movido = await cambiarEstadoProyecto(proyectoId, "en_formulacion", "listo", null);
  if (!movido) return "El proyecto cambió de estado mientras tanto.";
  await fotografiarModeloMga(proyectoId, "declarar_listo", responsable);
  return null;
}
