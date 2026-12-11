import "server-only";
import { modelosChat } from "@/features/chat/server/modelos-chat";
import { esfuerzoPorDefecto, type Esfuerzo } from "@/features/chat/schemas";
import { modelo, modeloPorId, nombreModelo, type RolAgente } from "@/lib/ai/models";
import type { EleccionModelo } from "../schemas";

/**
 * Modelo y esfuerzo con que corre un agente de la ideación. Lo que eligió el
 * equipo en la barra se valida contra los modelos del chat: un modelo que no
 * está cae al primero, y un esfuerzo que ese modelo no distingue, al del agente
 * (o al nivel por defecto del modelo). Sin elección, el modelo del rol.
 */
export async function modeloElegido(rol: RolAgente, eleccion: EleccionModelo | undefined, porDefecto: Esfuerzo) {
  const opcion = eleccion?.modelo || eleccion?.esfuerzo ? await elegible(eleccion.modelo) : null;
  if (!opcion) return { id: await nombreModelo(rol), modelo: await modelo(rol), esfuerzo: porDefecto };

  const { esfuerzos } = opcion;
  const esfuerzo =
    eleccion?.esfuerzo && esfuerzos.includes(eleccion.esfuerzo)
      ? eleccion.esfuerzo
      : esfuerzos.includes(porDefecto)
        ? porDefecto
        : esfuerzoPorDefecto(esfuerzos);
  return { id: opcion.id, modelo: modeloPorId(opcion.id), esfuerzo };
}

async function elegible(id: string | undefined) {
  const opciones = await modelosChat();
  return opciones.find((o) => o.id === id) ?? opciones[0] ?? null;
}
