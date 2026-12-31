import type { DatosMensajeHilo, FilaMensajeFase, FilaMensajeHilo, MensajeFase, MensajeHilo, MensajeIdea, TrabajoMensaje } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS } from "@/features/conversaciones/conversacion";

/*
 * Los mensajes de los hilos de Ideación (`mensajes_hilo`): cada uno queda
 * atado a la versión de la idea sobre la que se escribió. Los hilos de
 * Estructuración y Formulación guardan los suyos en `mensajes_fase` (ver
 * `features/agentes/mensajes.ts`).
 */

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

/**
 * Un mensaje de `mensajes_fase` para que Hugo lo relea en Ideación. Si se
 * escribió en otra etapa y el proyecto volvió, lo dice. Si es de Ideación,
 * conserva la versión de la idea sobre la que se escribió.
 */
export function mensajeDeOtraEtapa(fila: FilaMensajeFase, ideacionId: string | null): MensajeHilo {
  const deIdeacion = fila.datos.etapa === "ideacion";
  return {
    id: fila.id,
    hiloId: fila.hiloId,
    ideacionId: deIdeacion ? fila.ideacionId : ideacionId,
    de: fila.de,
    texto: deIdeacion ? fila.texto : `[Cuando el proyecto estaba en una etapa posterior] ${fila.texto}`,
    en: fila.createdAt.toISOString(),
    autor: fila.autor,
    respondeA: fila.respondeA,
    ajuste: null,
    ...(fila.datos.error ? { error: true } : {}),
  };
}

/**
 * Un mensaje del chat común como lo leen la ficha y el hilo de la idea: de sus
 * cambios, solo los de la versión sobre la que se escribió.
 */
export function mensajeComunAIdea(m: MensajeFase): MensajeHilo {
  const cambios = (m.edicion ?? []).flatMap((e) => (e.tipo === "idea" && e.ideacionId === m.ideacionId ? e.cambios : []));
  return {
    id: m.id,
    hiloId: m.hiloId,
    ideacionId: m.ideacionId ?? null,
    de: m.de,
    texto: m.texto,
    en: m.en,
    autor: m.autor,
    respondeA: m.respondeA,
    ajuste: null,
    ...(cambios.length > 0 ? { edicion: cambios } : {}),
    ...(m.deshecha ? { deshecha: m.deshecha } : {}),
    // En Ideación solo hay pasos de los que ya conoce el hilo de la idea.
    ...(m.trabajo ? { trabajo: m.trabajo as TrabajoMensaje } : {}),
    ...(m.hallazgos ? { hallazgos: m.hallazgos } : {}),
    ...(m.validacion ? { validacion: m.validacion } : {}),
    ...(m.error ? { error: true } : {}),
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

/** Cuánto se espera a que aparezca la versión que Hugo dijo que preparaba desde un hilo. */
export const ESPERA_AJUSTE_MS = 2 * 60 * 1000;

/**
 * Si Hugo acaba de decir en un hilo que prepara otra versión y esa versión
 * todavía no existe. Solo pasa con los mensajes del chat de Ideación anterior
 * (`mensajes_hilo`), que ya no recibe nuevos. Mientras tanto la página debe seguir refrescándose
 * para ver a Hugo idear. Si no la lanza, deja un aviso en el hilo y esto deja
 * de valer. `ultimaId` es la última ideación del proyecto.
 */
export function ajusteEnCamino(mensajes: readonly MensajeHilo[], ultimaId: string | undefined, ahora = new Date()): boolean {
  const ultimos = new Map<string, MensajeHilo>();
  for (const m of mensajes) ultimos.set(m.hiloId, m);
  const limite = ahora.getTime() - ESPERA_AJUSTE_MS;
  return [...ultimos.values()].some(
    (m) => m.de === "hugo" && !m.error && Boolean(m.ajuste) && m.ideacionId === ultimaId && new Date(m.en).getTime() > limite,
  );
}

/** Los mensajes de una versión de la idea, de todos los hilos, en el orden en que se escribieron. */
export function mensajesDeIdeacion<M extends MensajeHilo>(mensajes: readonly M[], ideacionId: string): M[] {
  return mensajes.filter((m) => m.ideacionId === ideacionId);
}
