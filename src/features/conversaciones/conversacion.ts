import type { OpcionHilo } from "@/db/schema";

/**
 * Tiempo tras el que un mensaje del equipo sin respuesta se da por perdido
 * (la corrida se perdió sin avisar): el hilo deja de esperar y se puede
 * escribir otra vez. Vale para todos los hilos: cubre los dos intentos de
 * `conversar-idea` y de `conversar-fase`, de hasta 5 minutos cada uno (el
 * `maxDuration` del endpoint de Inngest), más la cola. Si aun así Hugo contesta
 * tarde, su respuesta se descarta (ver `agregarMensajeHilo` y `agregarMensajeFase`).
 */
export const ESPERA_RESPUESTA_HUGO_MS = 12 * 60 * 1000;

/** Largo máximo de un mensaje al hilo, escrito o sugerido por Hugo. */
export const MAX_TEXTO_MENSAJE = 3000;

/** Respuestas sugeridas que se muestran bajo un mensaje de Hugo. */
export const MAX_OPCIONES = 3;
const MAX_ETIQUETA = 60;

/**
 * Las respuestas sugeridas que propuso Hugo, listas para mostrar: sin vacías,
 * sin etiquetas repetidas ni demasiado largas para un botón, sin mensajes que
 * no cabrían en el hilo, y a lo sumo `MAX_OPCIONES`.
 */
export function limpiarOpciones(opciones: OpcionHilo[] | null | undefined): OpcionHilo[] {
  const vistas = new Set<string>();
  return (opciones ?? [])
    .map((o) => ({ etiqueta: o.etiqueta.trim(), mensaje: o.mensaje.trim(), ...(o.accion ? { accion: o.accion } : {}) }))
    .filter((o) => {
      const clave = o.etiqueta.toLowerCase();
      if (!o.etiqueta || !o.mensaje || o.etiqueta.length > MAX_ETIQUETA || o.mensaje.length > MAX_TEXTO_MENSAJE) return false;
      if (vistas.has(clave)) return false;
      vistas.add(clave);
      return true;
    })
    .slice(0, MAX_OPCIONES);
}
