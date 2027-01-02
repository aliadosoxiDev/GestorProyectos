import "server-only";
import { eliminarArchivos } from "@/lib/storage";
import { borrarAdjuntosSinEnviar } from "../data/borrar-adjuntos-sin-enviar";

/** Cuánto se conserva un archivo que se subió para un mensaje que no se ha enviado. */
const PLAZO_MS = 24 * 60 * 60 * 1000;

/** Borra los archivos de chat que nunca se enviaron. Devuelve cuántos. */
export async function limpiarAdjuntosSinEnviar(ahora = Date.now()): Promise<number> {
  const rutas = await borrarAdjuntosSinEnviar(new Date(ahora - PLAZO_MS));
  if (rutas.length > 0) await eliminarArchivos(rutas);
  return rutas.length;
}
