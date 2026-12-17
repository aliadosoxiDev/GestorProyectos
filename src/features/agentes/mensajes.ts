import type { DatosMensajeFase, FilaMensajeFase, MensajeFase } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS } from "@/features/conversaciones/conversacion";
import { notaDeEdicion } from "./domain/edicion";

/** Un mensaje como lo guarda `mensajes_fase` y como lo usan el hilo y Hugo. */
export function filaAMensajeFase(fila: FilaMensajeFase): MensajeFase {
  return {
    ...fila.datos,
    id: fila.id,
    hiloId: fila.hiloId,
    de: fila.de,
    texto: fila.texto,
    en: fila.createdAt.toISOString(),
    autor: fila.autor,
    respondeA: fila.respondeA,
  };
}

/** Lo que va a la columna `datos`: lo que no tiene columna propia. */
export function datosDeMensajeFase(mensaje: MensajeFase): DatosMensajeFase {
  const { opciones, trabajo, accion, edicion, deshecha, error } = mensaje;
  return {
    ...(opciones ? { opciones } : {}),
    ...(trabajo ? { trabajo } : {}),
    ...(accion ? { accion } : {}),
    ...(edicion ? { edicion } : {}),
    ...(deshecha ? { deshecha } : {}),
    ...(error ? { error } : {}),
  };
}

/** Si el último mensaje del hilo es del equipo y Hugo todavía lo está contestando. */
export function esperaRespuesta(ultimo: { de: MensajeFase["de"]; en: string | Date } | undefined, ahora = new Date()): boolean {
  return ultimo?.de === "equipo" && new Date(ultimo.en).getTime() > ahora.getTime() - ESPERA_RESPUESTA_HUGO_MS;
}

/**
 * Los mensajes del equipo que Hugo está contestando: el último de cada hilo,
 * si es del equipo y no lleva más de `ESPERA_RESPUESTA_HUGO_MS` sin respuesta.
 */
export function pendientesFase(mensajes: readonly MensajeFase[], ahora = new Date()): MensajeFase[] {
  const ultimos = new Map<string, MensajeFase>();
  for (const m of mensajes) ultimos.set(m.hiloId, m);
  return [...ultimos.values()].filter((m) => esperaRespuesta(m, ahora)).sort((a, b) => a.en.localeCompare(b.en));
}

/** Cuánto se espera a que el código lance la acción que Hugo dejó lista. */
export const ESPERA_ACCION_MS = 2 * 60 * 1000;

/**
 * Si Hugo dejó lista una acción hace poco y el código todavía no la lanza: la
 * función de Inngest guarda la respuesta y la lanza en otro paso. Mientras
 * tanto la página sigue refrescándose para ver cómo terminó.
 */
export function accionEnCamino(mensajes: readonly MensajeFase[], ahora = new Date()): boolean {
  return mensajes.some((m) => m.accion?.lanzada === null && ahora.getTime() - new Date(m.en).getTime() < ESPERA_ACCION_MS);
}

/** La respuesta de Hugo a `mensajeId` que ya quedó guardada: un reintento la reusa. */
export function respuestaGuardadaFase(mensajes: readonly MensajeFase[], mensajeId: string): MensajeFase | null {
  return mensajes.find((m) => m.de === "hugo" && m.respondeA === mensajeId && !m.error) ?? null;
}

const ACCIONES: Record<NonNullable<MensajeFase["accion"]>["tipo"], string> = {
  evaluar: "lanzó la evaluación del expediente",
  armar_presupuesto: "lanzó el armado del presupuesto y el cronograma",
  redactar: "lanzó la redacción del documento técnico",
};

/** Cómo terminó la acción que Hugo lanzó con un mensaje, dicho para que la relea. */
export function notaDeAccion(m: MensajeFase): string | null {
  if (!m.accion) return null;
  if (m.accion.lanzada === false) return `(Hugo intentó: ${ACCIONES[m.accion.tipo]}, pero no se lanzó: ${m.accion.motivo ?? "sin motivo"}.)`;
  return `(Hugo ${ACCIONES[m.accion.tipo]}.)`;
}

/** Mensajes que Hugo relee al contestar: bastan para seguir el hilo sin inflar el contexto. */
export const MAX_HISTORIAL_FASE = 40;

/** Lo que se habló en el hilo hasta el mensaje que Hugo contesta, como lo lee él. */
export function historialParaHugo(mensajes: readonly MensajeFase[]): { de: MensajeFase["de"]; texto: string }[] {
  return mensajes.slice(-MAX_HISTORIAL_FASE).map((m) => {
    const notas = m.de === "hugo" ? [notaDeEdicion(m), notaDeAccion(m)].filter((n) => n !== null) : [];
    return { de: m.de, texto: [m.texto, ...notas].join("\n\n") };
  });
}
