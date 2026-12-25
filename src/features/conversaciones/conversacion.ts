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

/**
 * Mensajes que Hugo relee completos de su hilo al contestar: bastan para
 * seguirlo sin inflar el contexto. Lo anterior lo encuentra con `buscarHilos`.
 */
export const MAX_MENSAJES_RELEIDOS = 40;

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
/**
 * Una opción que pide aprobar. Tocarla solo le manda un mensaje a Hugo, que no
 * puede aprobar: para eso está el botón Aprobar idea.
 */
export const pideAprobar = ({ etiqueta }: OpcionHilo) => /^(aprobar|aprobamos|apruebo|aprueba)(?=\s|$)/i.test(etiqueta.trim());

/**
 * Una opción que confirma lo propuesto. Junto a una tarjeta sobra y daña: el
 * clic manda un mensaje, la conversación sigue y la tarjeta queda vencida.
 */
export const pideConfirmar = ({ etiqueta }: OpcionHilo) => /^(s[ií],? )?(confirm(ar|o|amos|a|ado)|idear|rehacer)(?=[\s,]|$)/iu.test(etiqueta.trim());

/**
 * Una opción que da la idea por aprobada. Con la idea en revisión es falsa: al
 * tocarla, el equipo se lo afirmaría a Hugo en su propio mensaje.
 */
export const daPorAprobada = ({ etiqueta, mensaje }: OpcionHilo) =>
  /(?<!\bno )(?<!\bno se )\b(?:est[aá]|fue|qued[oó]|aprobamos|aprob[oó]|idea|ficha)(?: ya)?(?: (?:aprobada|la (?:idea|ficha)))(?![\p{L}])/iu.test(`${etiqueta}. ${mensaje}`);

/**
 * Si Hugo le dice al equipo que pulse Idear y no dejó el botón, se agrega: sin
 * él, el equipo pegaba el texto en el chat y lo enviaba como mensaje.
 */
export function conOpcionIdear(texto: string, opciones: OpcionHilo[]): OpcionHilo[] {
  if (opciones.some((o) => o.accion === "idear") || !/\b(pulsa|pulsar|toca|usa)\b[^.\n]{0,40}\bidear\b/i.test(texto)) return opciones;
  const idear: OpcionHilo = { etiqueta: "Idear con lo conversado", mensaje: "Arma la idea con lo que acordamos en este chat.", accion: "idear" };
  return [idear, ...opciones].slice(0, MAX_OPCIONES);
}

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
