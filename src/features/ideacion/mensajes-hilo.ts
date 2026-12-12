import type { DatosMensajeHilo, FilaMensajeHilo, MensajeHilo, MensajeIdea } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS } from "./conversacion";

/** Nombre del hilo que tiene todo proyecto: donde se ideó la primera vez. */
export const TITULO_HILO_PRINCIPAL = "Hilo principal";

/** Lo que queda en el hilo cuando el equipo detiene una respuesta de Hugo. */
export const RESPUESTA_DETENIDA = "Respuesta detenida. Hugo no terminó de contestar este mensaje ni guardó lo que alcanzó a hacer.";

const MAX_TITULO = 60;

/** El título de un hilo nuevo: su primer mensaje en una línea, recortado. */
export function tituloDeHilo(texto: string): string {
  const linea = texto.replace(/\s+/g, " ").trim();
  if (!linea) return "Hilo nuevo";
  return linea.length > MAX_TITULO ? `${linea.slice(0, MAX_TITULO - 1).trimEnd()}…` : linea;
}

/** Un mensaje como lo guarda `mensajes_hilo` y como lo usan el hilo y Hugo. */
export function filaAMensaje(fila: FilaMensajeHilo): MensajeHilo {
  return {
    ...fila.datos,
    id: fila.id,
    hiloId: fila.hiloId,
    ideacionId: fila.ideacionId,
    de: fila.de,
    texto: fila.texto,
    en: fila.createdAt.toISOString(),
    autor: fila.autor,
    respondeA: fila.respondeA,
  };
}

/** Lo que de un mensaje tiene columna propia en `mensajes_hilo`. */
const CON_COLUMNA = new Set<string>(["id", "de", "texto", "en", "autor", "respondeA"] satisfies (keyof MensajeIdea)[]);

/** Lo que va a la columna `datos`: todo menos lo que ya tiene columna propia. */
export function datosDeMensaje(mensaje: MensajeIdea): DatosMensajeHilo {
  return Object.fromEntries(Object.entries(mensaje).filter(([clave]) => !CON_COLUMNA.has(clave))) as DatosMensajeHilo;
}

/**
 * Los mensajes del equipo que Hugo está contestando: el último de cada hilo,
 * si es del equipo y no lleva más de `ESPERA_RESPUESTA_HUGO_MS` sin respuesta.
 * De los más antiguos a los más recientes, que es el orden en que Hugo los
 * contesta: los turnos de un proyecto van de a uno.
 */
export function mensajesPendientes<M extends MensajeHilo>(mensajes: readonly M[], ahora = new Date()): M[] {
  const ultimos = new Map<string, M>();
  for (const m of mensajes) ultimos.set(m.hiloId, m);
  const limite = ahora.getTime() - ESPERA_RESPUESTA_HUGO_MS;
  return [...ultimos.values()]
    .filter((m) => m.de === "equipo" && new Date(m.en).getTime() > limite)
    .sort((a, b) => a.en.localeCompare(b.en));
}

/** Los mensajes de una versión de la idea, de todos los hilos, en el orden en que se escribieron. */
export function mensajesDeIdeacion<M extends MensajeHilo>(mensajes: readonly M[], ideacionId: string): M[] {
  return mensajes.filter((m) => m.ideacionId === ideacionId);
}
