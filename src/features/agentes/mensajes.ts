import type { AccionFase, DatosMensajeFase, FilaMensajeFase, MensajeFase, MensajeHilo } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS, MAX_MENSAJES_RELEIDOS } from "@/features/conversaciones/conversacion";
import { mensajesParaHugo } from "@/features/ideacion/conversacion";
import { notaDeEdicion } from "./domain/edicion";
import { esperaConfirmacion } from "./domain/propuestas";

/** Un mensaje como lo guarda `mensajes_fase` y como lo usan el hilo y Hugo. */
export function filaAMensajeFase(fila: FilaMensajeFase): MensajeFase {
  return {
    ...fila.datos,
    // También cuando llega una fila completa por fuera de las consultas del chat.
    ...(fila.datos.edicion && { edicion: fila.datos.edicion.map((e) => {
      if (e.tipo !== "armado") return e;
      const { tipo, proyectoId, versionAntes, totalAntes, totalDespues } = e;
      return { tipo, proyectoId, versionAntes, totalAntes, totalDespues };
    }) }),
    id: fila.id,
    hiloId: fila.hiloId,
    de: fila.de,
    texto: fila.texto,
    en: fila.createdAt.toISOString(),
    autor: fila.autor,
    respondeA: fila.respondeA,
    ...(fila.ideacionId ? { ideacionId: fila.ideacionId } : {}),
  };
}

/**
 * Un mensaje de Ideación, para releerlo cuando la conversación sigue en otra
 * etapa. Lo que cambió en la ficha y sobre qué versión se escribió van en el
 * texto: desde aquí ya no se deshace ni se lanza.
 */
export function mensajeIdeaAFase(mensaje: MensajeHilo, ideaVigenteId: string | null, nombres: ReadonlyMap<string, string | null> = new Map()): MensajeFase {
  const [{ texto }] = mensajesParaHugo([mensaje], ideaVigenteId, nombres);
  return {
    id: mensaje.id,
    hiloId: mensaje.hiloId,
    de: mensaje.de,
    texto,
    en: mensaje.en,
    autor: mensaje.autor,
    respondeA: mensaje.respondeA ?? null,
    etapa: "ideacion",
    ...(mensaje.error ? { error: true } : {}),
  };
}

/** Lo que va a la columna `datos`: lo que no tiene columna propia. */
export function datosDeMensajeFase(mensaje: MensajeFase): DatosMensajeFase {
  const { opciones, trabajo, accion, edicion, deshecha, hallazgos, validacion, error, etapa } = mensaje;
  return {
    ...(opciones ? { opciones } : {}),
    ...(trabajo ? { trabajo } : {}),
    ...(accion ? { accion } : {}),
    ...(edicion ? { edicion } : {}),
    ...(deshecha ? { deshecha } : {}),
    ...(hallazgos ? { hallazgos } : {}),
    ...(validacion ? { validacion } : {}),
    ...(error ? { error } : {}),
    ...(etapa ? { etapa } : {}),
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
  return mensajes.some((m) => {
    if (m.accion?.lanzada !== null || esperaConfirmacion(m.accion)) return false;
    // La confirmada se cuenta desde que la confirmaron, no desde la respuesta.
    const desde = m.accion.confirmacion?.en ?? m.en;
    return ahora.getTime() - new Date(desde).getTime() < ESPERA_ACCION_MS;
  });
}

/** La respuesta de Hugo a `mensajeId` que ya quedó guardada: un reintento la reusa. */
export function respuestaGuardadaFase(mensajes: readonly MensajeFase[], mensajeId: string): MensajeFase | null {
  return mensajes.find((m) => m.de === "hugo" && m.respondeA === mensajeId && !m.error) ?? null;
}

/** Cómo relee Hugo cada acción: lanzada por él al guardar, propuesta con tarjeta y hecha al confirmarla. */
const ACCIONES: Record<AccionFase, { propuesta: string; hecha: string }> = {
  idear: { propuesta: "preparar la idea o una versión nueva", hecha: "se lanzó la ideación" },
  aprobar_idea: { propuesta: "aprobar la idea", hecha: "la idea quedó aprobada" },
  evaluar: { propuesta: "evaluar el expediente", hecha: "se lanzó la evaluación del expediente" },
  armar_presupuesto: { propuesta: "armar el presupuesto y el cronograma", hecha: "se lanzó el armado del presupuesto y el cronograma" },
  preparar_certificados: { propuesta: "preparar los certificados", hecha: "se lanzó la propuesta del paquete, que el equipo confirma en la carpeta Certificados" },
  redactar: { propuesta: "redactar el documento técnico", hecha: "se lanzó la redacción del documento técnico" },
  aprobar_evaluacion: { propuesta: "aprobar la evaluación", hecha: "la evaluación quedó aprobada y el proyecto pasó a Formulación" },
  aprobar_documento: { propuesta: "aprobar el documento técnico", hecha: "el documento técnico quedó aprobado" },
  declarar_listo: { propuesta: "declarar el proyecto listo para radicar", hecha: "el proyecto quedó listo para radicar" },
};

/** Cómo terminó la acción que Hugo lanzó o propuso con un mensaje, dicho para que la relea. */
export function notaDeAccion(m: MensajeFase): string | null {
  const { accion } = m;
  if (!accion) return null;
  const { propuesta, hecha } = ACCIONES[accion.tipo];
  if (esperaConfirmacion(accion)) return `(Hugo propuso ${propuesta} con una tarjeta. Nadie la confirmó y venció al seguir el chat: no se hizo nada y no hay que rechazarla.)`;
  if (accion.confirmacion) {
    if (accion.lanzada === false) return `(Hugo propuso ${propuesta}. Una persona lo confirmó, pero no se pudo: ${accion.motivo ?? "sin motivo"}.)`;
    const corregidos = accion.cambios?.filter((c) => c.propuesto !== undefined) ?? [];
    const correcciones = corregidos.length > 0 ? ` Al confirmar corrigió: ${corregidos.map((c) => `${c.dato}, ${c.despues} en vez de ${c.propuesto}`).join(". ")}.` : "";
    return `(Hugo propuso ${propuesta}. Una persona lo confirmó y ${hecha}.${correcciones})`;
  }
  if (accion.lanzada === false) return `(Hugo intentó ${propuesta}, pero no se lanzó: ${accion.motivo ?? "sin motivo"}.)`;
  return `(Hugo dejó lista la acción de ${propuesta} y ${hecha}.)`;
}

/** Mensajes que Hugo relee al contestar. */
export const MAX_HISTORIAL_FASE = MAX_MENSAJES_RELEIDOS;

/** Lo que se habló en el hilo hasta el mensaje que Hugo contesta, como lo lee él. */
export function historialParaHugo(mensajes: readonly MensajeFase[]): { de: MensajeFase["de"]; texto: string }[] {
  return mensajes.slice(-MAX_HISTORIAL_FASE).map((m) => {
    const notas = m.de === "hugo" ? [notaDeEdicion(m), notaDeAccion(m)].filter((n) => n !== null) : [];
    return { de: m.de, texto: [m.texto, ...notas].join("\n\n") };
  });
}
