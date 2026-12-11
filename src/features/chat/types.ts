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
 * Modelo que se puede elegir en el chat: `id` va a la API, `nombre` y `logo`
 * (del proveedor, o null si no se reconoce) a la pantalla, y `esfuerzos` son
 * los niveles que el modelo distingue, de menor a mayor.
 */
export type OpcionModelo = { id: string; nombre: string; logo: string | null; esfuerzos: Esfuerzo[] };

/** Resumen de estado del agente de una etapa para la pestaña del panel lateral. */
export type MetaAgenteEtapa = {
  titulo: string;
  estado: string;
  tono: "neutro" | "trabajando" | "accion" | "exito" | "alerta" | "error";
  requiereAccion: boolean;
  enProceso: boolean;
  /** El agente se muestra como hilo con su propio compositor: ocupa todo el alto y maneja su scroll. */
  hilo?: boolean;
};
