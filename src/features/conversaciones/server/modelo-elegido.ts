import "server-only";
import { opcionElegible } from "@/lib/ai/modelos-elegibles";
import { modelo, modeloPorId, nombreModelo, type RolAgente } from "@/lib/ai/models";
import type { EleccionModelo } from "@/features/conversaciones/schemas";
import { esfuerzoElegido, esfuerzoMinimo, type Esfuerzo } from "@/lib/esfuerzos";

/**
 * Modelo y esfuerzo con que corre un agente (el ideador, el asistente de un
 * hilo de Ideación o el de un hilo de fase). Lo que eligió el equipo en la
 * barra se valida contra los modelos del chat: un modelo que no está cae al
 * primero, y un esfuerzo que ese modelo no distingue, al del agente (o al nivel
 * por defecto del modelo). Sin elección, el modelo del rol.
 */
export async function modeloElegido(rol: RolAgente, eleccion: EleccionModelo | undefined, porDefecto: Esfuerzo) {
  const opcion = eleccion?.modelo || eleccion?.esfuerzo ? await opcionElegible(eleccion.modelo) : null;
  // Claude y DeepSeek en DeepInfra aceptan "low".
  if (!opcion) return { id: await nombreModelo(rol), modelo: await modelo(rol), esfuerzo: porDefecto, esfuerzoMinimo: "low" as Esfuerzo };

  const esfuerzo = esfuerzoElegido(opcion.esfuerzos, eleccion?.esfuerzo, porDefecto);
  // El nivel más bajo que ofrece el modelo, para los pasos que solo pasan a limpio.
  return { id: opcion.id, modelo: modeloPorId(opcion.id), esfuerzo, esfuerzoMinimo: esfuerzoMinimo(opcion.esfuerzos, esfuerzo) };
}
