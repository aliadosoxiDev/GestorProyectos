"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import type { OrigenIdeacion, RespuestaIdea } from "@/db/schema";
import { armarModeloMgaSinBloquear } from "@/features/mga/server/armar-modelo-mga";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { getClientSubscriptionToken } from "inngest/react";
import { inngest } from "@/inngest/client";
import { canalCorridaIdea, canalHiloIdea } from "./canal";
import { formatosSolicitados, ideacionCancelada, ideacionMensaje, ideacionRespondida, ideacionSolicitada } from "@/inngest/events";
import { avisarEdicionDeshecha } from "@/inngest/edicion-deshecha";
import { requireUser } from "@/lib/auth";
import { agregarMensajeHilo } from "./data/agregar-mensaje-hilo";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearHilo } from "@/features/conversaciones/data/crear-hilo";
import { crearIdeacion } from "./data/crear-ideacion";
import { deshacerEdicionIdea } from "./data/deshacer-edicion-idea";
import { marcarIdeacionFallida } from "./data/marcar-ideacion-fallida";
import { obtenerHilo } from "@/features/conversaciones/data/obtener-hilo";
import { obtenerIdeacion } from "./data/obtener-ideacion";
import { obtenerUltimaIdeacion } from "./data/obtener-ultima-ideacion";
import { obtenerUltimoMensajeHilo } from "./data/obtener-ultimo-mensaje-hilo";
import { registrarRespuestasIdea } from "./data/registrar-respuestas-idea";
import { registrarRevisionIdea } from "./data/registrar-revision-idea";
import { ideacionEnProceso, ideacionReintentable, limiteVencimiento, sinIdeaPropuesta } from "./domain/estados";
import { RESPUESTA_DETENIDA, tituloDeHilo } from "@/features/conversaciones/hilos";
import { conNota, resolverRespuestas } from "./domain/preguntas";
import { type EleccionModelo } from "@/features/conversaciones/schemas";
import { cancelarIdeaSchema, deshacerEdicionSchema, detenerRespuestaSchema, mensajeIdeaSchema, respuestasIdeaSchema, revisionIdeaSchema, solicitudIdeaSchema } from "./schemas";

/** La ideación corre en Inngest: estas acciones solo registran y disparan el evento. */

/**
 * El hilo de ideación donde se escribe: el principal si no se dice cuál (se
 * crea la primera vez), uno nuevo que abre este envío con `texto` como título
 * o uno que ya existe, que tiene que ser del proyecto.
 */
async function resolverHilo({
  proyectoId,
  hiloId,
  hiloNuevo,
  texto,
  usuarioId,
}: {
  proyectoId: string;
  hiloId: string | null;
  hiloNuevo: boolean;
  texto: string;
  usuarioId: string;
}) {
  if (!hiloId) return (await asegurarHiloPrincipal({ proyectoId, fase: "ideacion", creadoPor: usuarioId })).id;
  if (hiloNuevo) await crearHilo({ id: hiloId, proyectoId, fase: "ideacion", titulo: tituloDeHilo(texto), creadoPor: usuarioId });
  const hilo = await obtenerHilo(hiloId);
  if (hilo?.proyectoId !== proyectoId) throw new Error("Ese chat no es de este proyecto");
  return hilo.id;
}

/** Una ideación nueva hereda las decisiones del equipo de la idea en que se basa. */
async function lanzar(valores: {
  proyectoId: string;
  iniciadaPor: string;
  indicaciones: string | null;
  basadaEn: { id: string; respuestas: RespuestaIdea[] } | null;
  origen: OrigenIdeacion;
  hiloId: string;
  reintentoDe?: string;
  eleccion?: EleccionModelo;
}) {
  const { eleccion, reintentoDe, ...datos } = valores;
  const ideacion = await crearIdeacion({
    ...datos,
    basadaEn: valores.basadaEn?.id ?? null,
    respuestas: valores.basadaEn?.respuestas ?? [],
  });
  try {
    await inngest.send(ideacionSolicitada.create({ ideacionId: ideacion.id, proyectoId: valores.proyectoId, reintentoDe, ...eleccion }));
  } catch (err) {
    await marcarIdeacionFallida({
      ideacionId: ideacion.id,
      error: err instanceof Error ? err.message : "No se pudo encolar la ideación",
    });
    throw err;
  }
}

/**
 * Pide a Hugo que proponga la idea del proyecto. Solo en ideación y si no hay
 * otra corriendo. Si ya hay una idea, la nueva parte de ella.
 */
export async function solicitarIdea(input: z.input<typeof solicitudIdeaSchema>) {
  const usuario = await requireUser();
  const { proyectoId, indicaciones, hiloId, hiloNuevo, modelo, esfuerzo } = solicitudIdeaSchema.parse(input);

  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) throw new Error("Proyecto no encontrado");
  if (estado !== "ideacion") throw new Error("Solo se idea un proyecto en ideación");

  const ultima = await obtenerUltimaIdeacion(proyectoId);
  // Se decide antes de marcar la vencida: después de marcarla también es un reintento.
  const reintento = ideacionReintentable(ultima);
  if (ultima?.estado === "esperando_respuestas") throw new Error("Hugo espera tus respuestas para seguir con la idea");
  if (ultima && ideacionEnProceso(ultima.estado)) {
    // Una corrida cancelada o perdida en Inngest deja la ideación en proceso: si no avanza hace rato, se da por vencida.
    const vencida = await marcarIdeacionFallida({
      ideacionId: ultima.id,
      error: "Hugo dejó de avanzar y se dio por vencida.",
      sinAvanzarDesde: limiteVencimiento(),
    });
    if (!vencida) throw new Error("Hugo ya está trabajando en la idea de este proyecto");
  }

  const hilo = await resolverHilo({ proyectoId, hiloId, hiloNuevo, texto: indicaciones || "Idear", usuarioId: usuario.id });
  await lanzar({
    proyectoId,
    iniciadaPor: usuario.id,
    indicaciones: indicaciones || null,
    basadaEn: ultima?.perfil ? ultima : null,
    reintentoDe: reintento ? ultima?.id : undefined,
    origen: "equipo",
    hiloId: hilo,
    eleccion: { modelo, esfuerzo },
  });
  refresh();
}

/**
 * Pide la idea de un proyecto recién creado que ya trae expediente: todo
 * proyecto entra por Ideación y Hugo arma el perfil con ese material.
 */
export async function idearConExpediente(proyectoId: string) {
  await requireUser();
  await solicitarIdea({ proyectoId: z.uuid().parse(proyectoId), indicaciones: null, hiloId: null });
}

/**
 * Detiene una ideación en curso (por ejemplo si el servidor se reinició y la
 * corrida se perdió) para que el equipo pueda volver a idear sin esperar.
 */
export async function cancelarIdea(input: z.input<typeof cancelarIdeaSchema>) {
  await requireUser();
  const { ideacionId } = cancelarIdeaSchema.parse(input);

  const ideacion = await obtenerIdeacion(ideacionId);
  if (!ideacion) throw new Error("Ideación no encontrada");

  const detenida = await marcarIdeacionFallida({
    ideacionId: ideacion.id,
    error: "La detuvo el equipo antes de terminar.",
  });
  if (!detenida) throw new Error("La ideación ya no está en proceso");

  try {
    await inngest.send(ideacionCancelada.create({ ideacionId: ideacion.id }));
  } catch (err) {
    console.warn("cancelarIdea: no se pudo avisar a Inngest:", err);
  }
  refresh();
}

/**
 * Detiene la respuesta que Hugo está escribiendo en un hilo. Deja en el hilo
 * una respuesta "detenida" a ese mensaje: el turno en curso la ve, corta el
 * modelo y no guarda nada de lo que hizo (ni cambios a la ficha ni ajuste), y
 * el hilo queda libre para escribir otra vez.
 */
export async function detenerRespuestaHugo(input: z.input<typeof detenerRespuestaSchema>) {
  await requireUser();
  const { hiloId, mensajeId } = detenerRespuestaSchema.parse(input);

  const ultimo = await obtenerUltimoMensajeHilo(hiloId);
  if (ultimo?.id !== mensajeId || ultimo.de !== "equipo") throw new Error("Hugo ya terminó de contestar ese mensaje");

  const resultado = await agregarMensajeHilo({
    hiloId,
    ideacionId: ultimo.ideacionId,
    mensaje: {
      id: crypto.randomUUID(),
      de: "hugo",
      texto: RESPUESTA_DETENIDA,
      en: new Date().toISOString(),
      autor: null,
      respondeA: mensajeId,
      ajuste: null,
      error: true,
    },
  });
  if (resultado !== "agregado") throw new Error("Hugo ya terminó de contestar ese mensaje");
  refresh();
}

/**
 * Aprueba la idea o pide ajustes. Aprobarla lanza el llenado de los formatos
 * del expediente. Pedir ajustes la deja rechazada y lanza otra ideación que
 * parte de ella con el comentario como indicación.
 */
export async function revisarIdea(input: z.input<typeof revisionIdeaSchema>) {
  const usuario = await requireUser();
  const datos = revisionIdeaSchema.parse(input);

  const ideacion = await obtenerIdeacion(datos.ideacionId);
  if (!ideacion) throw new Error("Ideación no encontrada");

  const registrada = await registrarRevisionIdea({
    ideacionId: ideacion.id,
    aprobada: datos.aprobada,
    comentario: datos.comentario || null,
    revisorId: usuario.id,
  });
  if (!registrada) throw new Error("La idea ya no está esperando revisión");

  // Con la idea aprobada, Hugo empieza a armar el expediente llenando los formatos de la ART.
  if (datos.aprobada) {
    await inngest.send(formatosSolicitados.create({ proyectoId: ideacion.proyectoId, ideacionId: ideacion.id }));
    await armarModeloMgaSinBloquear(ideacion.proyectoId);
  } else if ((await obtenerEstadoProyecto(ideacion.proyectoId)) === "ideacion") {
    // La versión nueva sigue en el hilo donde se ideó la rechazada.
    const hiloId = ideacion.hiloId ?? (await resolverHilo({ proyectoId: ideacion.proyectoId, hiloId: null, hiloNuevo: false, texto: "", usuarioId: usuario.id }));
    await lanzar({ proyectoId: ideacion.proyectoId, iniciadaPor: usuario.id, indicaciones: datos.comentario, basadaEn: ideacion, origen: "revision", hiloId });
  }
  refresh();
}

/**
 * Responde las preguntas que hizo Hugo antes de armar el perfil. Una pregunta
 * sin respuesta (o todas, con "Que Hugo decida") la decide Hugo. Lo que el
 * equipo escriba aparte queda como una decisión más.
 */
export async function responderPreguntasIdea(input: z.input<typeof respuestasIdeaSchema>) {
  await requireUser();
  const datos = respuestasIdeaSchema.parse(input);

  const ideacion = await obtenerIdeacion(datos.ideacionId);
  if (!ideacion?.preguntas) throw new Error("Hugo no tiene preguntas en esta ideación");

  const registrada = await registrarRespuestasIdea({
    ideacionId: ideacion.id,
    respuestas: conNota(resolverRespuestas(ideacion.preguntas, datos.respuestas), datos.nota),
  });
  if (!registrada) throw new Error("Las preguntas ya no están esperando respuesta");

  await inngest.send(ideacionRespondida.create({ ideacionId: ideacion.id, modelo: datos.modelo, esfuerzo: datos.esfuerzo }));
  refresh();
}

/**
 * El equipo le escribe a Hugo en un hilo de Ideación. Hugo contesta en
 * Inngest. Sobre una idea ya propuesta responde la pregunta o, si entiende un
 * cambio concreto, cambia la ficha o lanza otra versión con ese ajuste. Antes
 * de idear (`ideacionId` null) contesta sobre el proyecto, el expediente y la
 * norma, sin cambiar nada.
 */
export async function escribirAHugo(input: z.input<typeof mensajeIdeaSchema>) {
  const usuario = await requireUser();
  const { proyectoId, ideacionId, texto, hiloId: destino, hiloNuevo, modelo, esfuerzo, pantalla } = mensajeIdeaSchema.parse(input);

  if ((await obtenerEstadoProyecto(proyectoId)) !== "ideacion") throw new Error("El proyecto ya salió de ideación");
  const ultima = await obtenerUltimaIdeacion(proyectoId);
  if (ideacionId) {
    // Solo se conversa sobre la última versión: un ajuste sobre una anterior abriría una corrida paralela.
    if (ultima?.id !== ideacionId) throw new Error("Hay una versión más reciente de la idea. Escríbele a Hugo sobre esa.");
  } else if (!sinIdeaPropuesta(ultima)) {
    throw new Error("Ya hay una idea en curso. Escríbele a Hugo sobre esa.");
  }

  const hiloId = await resolverHilo({ proyectoId, hiloId: destino, hiloNuevo, texto, usuarioId: usuario.id });
  const mensajeId = crypto.randomUUID();
  const resultado = await agregarMensajeHilo({
    hiloId,
    ideacionId,
    mensaje: { id: mensajeId, de: "equipo", texto, en: new Date().toISOString(), autor: usuario.id, ajuste: null },
  });
  if (resultado !== "agregado") throw new Error("Hugo todavía está contestando en este chat o la idea ya no admite mensajes");

  try {
    await inngest.send(ideacionMensaje.create({ ideacionId, proyectoId, hiloId, mensajeId, modelo, esfuerzo, pantalla }));
  } catch (err) {
    // Sin el evento nadie contesta: Hugo lo dice en el hilo para que no quede esperando.
    await agregarMensajeHilo({
      hiloId,
      ideacionId,
      mensaje: {
        id: crypto.randomUUID(),
        de: "hugo",
        texto: "No me llegó tu mensaje. Escríbelo de nuevo.",
        en: new Date().toISOString(),
        autor: null,
        respondeA: mensajeId,
        ajuste: null,
        error: true,
      },
    });
    refresh();
    throw err;
  }
  refresh();
}

/**
 * Deshace los cambios que Hugo hizo en la ficha con un mensaje del hilo: los
 * campos vuelven a su texto anterior y el mensaje queda marcado. No pasa por
 * el modelo.
 */
export async function deshacerEdicion(input: z.input<typeof deshacerEdicionSchema>) {
  const usuario = await requireUser();
  const { ideacionId, mensajeId } = deshacerEdicionSchema.parse(input);

  const ideacion = await obtenerIdeacion(ideacionId);
  if (!ideacion) throw new Error("Ideación no encontrada");
  if ((await obtenerEstadoProyecto(ideacion.proyectoId)) !== "ideacion") throw new Error("El proyecto ya salió de ideación");

  const resultado = await deshacerEdicionIdea({ ideacionId, mensajeId, usuarioId: usuario.id });
  if (resultado === "reemplazada") throw new Error("Esos textos ya cambiaron después. Dile a Hugo cómo deben quedar.");
  if (resultado === "no-aplica") throw new Error("Este cambio ya no se puede deshacer. Espera a que Hugo conteste o pídele el cambio.");
  await avisarEdicionDeshecha(ideacion.proyectoId, mensajeId);
  refresh();
}

/** Token para ver en vivo lo que Hugo escribe en el hilo de una idea, o en el hilo mismo antes de idear. */
export async function tokenHiloIdea(canalId: string) {
  await requireUser();
  const id = z.uuid().parse(canalId);
  return getClientSubscriptionToken(inngest, { channel: canalHiloIdea(id), topics: ["texto", "trabajo", "edicion", "listo"] });
}

/** Token para ver en vivo cómo avanza Hugo y el perfil que va escribiendo en una corrida de ideación. */
export async function tokenCorridaIdea(ideacionId: string) {
  await requireUser();
  const id = z.uuid().parse(ideacionId);
  return getClientSubscriptionToken(inngest, { channel: canalCorridaIdea(id), topics: ["borrador", "avance", "extraccion"] });
}
