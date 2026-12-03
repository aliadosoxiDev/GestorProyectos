import type { UIMessage } from "ai";
import type { Esfuerzo } from "./schemas";

/** Conversación que la página entrega al panel del chat. */
export type ConversacionInicial = {
  id: string;
  mensajes: UIMessage[];
};

/** Una fila del historial de conversaciones. */
export type ResumenConversacion = {
  id: string;
  titulo: string;
  actualizada: Date;
};

/**
 * Modelo que se puede elegir en el chat: `id` va a la API, `nombre` a la
 * pantalla y `esfuerzos` son los niveles que el modelo distingue, de menor a mayor.
 */
export type OpcionModelo = { id: string; nombre: string; esfuerzos: Esfuerzo[] };
