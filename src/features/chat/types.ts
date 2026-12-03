import type { UIMessage } from "ai";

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

/** Modelo que se puede elegir en el chat: `id` va a la API, `nombre` a la pantalla. */
export type OpcionModelo = { id: string; nombre: string };
