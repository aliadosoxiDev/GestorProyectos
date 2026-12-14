import "server-only";
import { esfuerzoElegido, type Esfuerzo } from "@/lib/esfuerzos";
import { modeloPorId } from "@/lib/ai/models";
import { opcionElegible } from "@/lib/ai/modelos-elegibles";

/**
 * Modelo y esfuerzo del chat ya validados. Un modelo que no está en
 * `modelosElegibles()` cae al de por defecto, y un esfuerzo que ese modelo no
 * distingue, a su nivel por defecto.
 */
export async function modeloChat(id: string | undefined, esfuerzo: Esfuerzo | undefined) {
  const elegido = await opcionElegible(id);
  if (!elegido) throw new Error("El worker local no responde o no tiene un modelo cargado");
  return {
    id: elegido.id,
    modelo: modeloPorId(elegido.id),
    esfuerzo: esfuerzoElegido(elegido.esfuerzos, esfuerzo),
  };
}
