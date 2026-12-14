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

/** Resumen de estado del agente de una etapa para la pestaña del panel lateral. */
export type MetaAgenteEtapa = {
  titulo: string;
  estado: string;
  tono: "neutro" | "trabajando" | "accion" | "exito" | "alerta" | "error";
  requiereAccion: boolean;
  enProceso: boolean;
};
