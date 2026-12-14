import "server-only";
import { esfuerzoPorDefecto, type Esfuerzo } from "@/lib/esfuerzos";
import { modeloPorId } from "@/lib/ai/models";
import { modelosElegibles } from "@/lib/ai/modelos-elegibles";

/**
 * Modelo y esfuerzo del chat ya validados. Un modelo que no está en
 * `modelosElegibles()` cae al de por defecto, y un esfuerzo que ese modelo no
 * distingue, a su nivel por defecto.
 */
export async function modeloChat(id: string | undefined, esfuerzo: Esfuerzo | undefined) {
  const opciones = await modelosElegibles();
  const elegido = opciones.find((o) => o.id === id) ?? opciones[0];
  if (!elegido) throw new Error("El worker local no responde o no tiene un modelo cargado");
  return {
    id: elegido.id,
    modelo: modeloPorId(elegido.id),
    esfuerzo: esfuerzo && elegido.esfuerzos.includes(esfuerzo) ? esfuerzo : esfuerzoPorDefecto(elegido.esfuerzos),
  };
}
