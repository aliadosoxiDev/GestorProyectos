"use server";

import { refresh } from "next/cache";
import { getClientSubscriptionToken } from "inngest/react";
import { z } from "zod";
import { asegurarHiloProyecto } from "@/features/conversaciones/data/asegurar-hilo-proyecto";
import { crearHilo } from "@/features/conversaciones/data/crear-hilo";
import { obtenerHilo } from "@/features/conversaciones/data/obtener-hilo";
import { RESPUESTA_DETENIDA, tituloDeHilo } from "@/features/conversaciones/hilos";
import { obtenerUltimaIdeacion } from "@/features/ideacion/data/obtener-ultima-ideacion";
import { ideacionEnProceso, sinIdeaPropuesta } from "@/features/ideacion/domain/estados";
import type { FaseHilo } from "@/db/schema";
import { obtenerEstadoProyecto } from "@/features/proyectos/data/obtener-estado-proyecto";
import { inngest } from "@/inngest/client";
import { avisarDatosCambiados } from "@/inngest/datos-cambiados";
import { avisarEdicionDeshecha } from "@/inngest/edicion-deshecha";
import { faseMensaje, formulacionEditada } from "@/inngest/events";
import { proyectoExiste } from "@/db/proyecto-existe";
import { archivoSchema } from "@/features/expediente/schemas";
import { requireUser } from "@/lib/auth";
import { crearUrlDeSubida, prefijoAdjuntoChat, rutaAdjuntoChat } from "@/lib/storage";
import { canalHiloFase } from "./canal";
import { agregarMensajeFase } from "./data/agregar-mensaje-fase";
import { deshacerEdicionFase } from "./data/deshacer-edicion-fase";
import { obtenerUltimoMensajeFase } from "./data/obtener-ultimo-mensaje-fase";
import { faseDelProyecto, motivoProyectoCerrado } from "./domain/fases";
import { confirmarPropuestaFaseSchema, deshacerEdicionFaseSchema, detenerRespuestaFaseSchema, mensajeFaseSchema, pasarAdjuntoSchema, registrarAdjuntoSchema } from "./schemas";
import { anotarAccionMensaje } from "./data/anotar-accion-mensaje";
import { confirmarPropuestaFase } from "./data/confirmar-propuesta-fase";
import { lanzarAccionFase } from "./server/lanzar-accion";
import { copiarAdjuntoAlExpediente } from "./server/adjunto-al-expediente";
import { registrarAdjuntoDelChat } from "./server/registrar-adjunto";

/** Hugo contesta en Inngest: estas acciones solo registran el mensaje y disparan el evento. */

/**
 * El hilo donde se escribe: el principal del proyecto si no se dice cuál (se
 * crea la primera vez), uno nuevo que abre este envío con `texto` como título
 * o uno que ya existe, que tiene que ser del proyecto. Vale uno abierto en otra
 * etapa, también en Ideación: la conversación sigue donde iba.
 */
async function resolverHilo(datos: { proyectoId: string; fase: FaseHilo; hiloId: string | null; hiloNuevo: boolean; texto: string; usuarioId: string }) {
  const { proyectoId, fase, hiloId, hiloNuevo, texto, usuarioId } = datos;
  if (!hiloId) return (await asegurarHiloProyecto({ proyectoId, fase, creadoPor: usuarioId })).id;
  if (hiloNuevo) await crearHilo({ id: hiloId, proyectoId, fase, titulo: tituloDeHilo(texto), creadoPor: usuarioId });
  const hilo = await obtenerHilo(hiloId);
  if (hilo?.proyectoId !== proyectoId) throw new Error("Ese chat no es de este proyecto");
  return hilo.id;
}

/**
 * La versión de la idea sobre la que se escribe en Ideación: la última, o null
 * si todavía no hay una. Con una corrida en marcha no se escribe: la idea que
 * va a salir todavía no existe.
 */
async function ideaDelMensaje(proyectoId: string): Promise<string | null> {
  const ultima = await obtenerUltimaIdeacion(proyectoId);
  if (!ultima || sinIdeaPropuesta(ultima)) return null;
  if (ideacionEnProceso(ultima.estado)) throw new Error("Hugo está trabajando en la idea. Escríbele cuando termine.");
  return ultima.id;
}

/**
 * El equipo le escribe a Hugo en un hilo del proyecto, en cualquier etapa.
 * Hugo contesta en Inngest y, si se lo piden, cambia lo que está en revisión,
 * lanza la evaluación o propone con una tarjeta idear, el presupuesto, la
 * redacción o un compromiso.
 */
export async function escribirAHugoEnFase(input: z.input<typeof mensajeFaseSchema>) {
  const usuario = await requireUser();
  const { proyectoId, hiloId: destino, hiloNuevo, texto, modelo, esfuerzo, pantalla, adjuntos } = mensajeFaseSchema.parse(input);

  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) throw new Error("Proyecto no encontrado");
  const fase = faseDelProyecto(estado) ?? "ideacion";
  const ideacionId = fase === "ideacion" ? await ideaDelMensaje(proyectoId) : null;

  const hiloId = await resolverHilo({ proyectoId, fase, hiloId: destino, hiloNuevo, texto, usuarioId: usuario.id });
  const mensajeId = crypto.randomUUID();
  const resultado = await agregarMensajeFase({
    id: mensajeId,
    hiloId,
    de: "equipo",
    texto,
    en: new Date().toISOString(),
    autor: usuario.id,
    respondeA: null,
    etapa: fase,
    ideacionId,
  }, undefined, { proyectoId, ids: adjuntos });
  if (resultado !== "agregado") throw new Error("Hugo todavía está contestando en este chat");

  try {
    await inngest.send(faseMensaje.create({ proyectoId, fase, hiloId, mensajeId, modelo, esfuerzo, pantalla, conAdjuntos: adjuntos.length > 0 }));
  } catch (err) {
    // Sin el evento nadie contesta: Hugo lo dice en el hilo para que no quede esperando.
    await agregarMensajeFase({
      id: crypto.randomUUID(),
      hiloId,
      de: "hugo",
      texto: "No me llegó tu mensaje. Escríbelo de nuevo.",
      en: new Date().toISOString(),
      autor: null,
      respondeA: mensajeId,
      error: true,
    });
    refresh();
    throw err;
  }
  refresh();
}

/**
 * Detiene la respuesta que Hugo está escribiendo en un hilo de fase. Deja una
 * respuesta "detenida": el turno en curso la ve, corta el modelo y no guarda
 * ni lanza nada.
 */
export async function detenerRespuestaEnFase(input: z.input<typeof detenerRespuestaFaseSchema>) {
  await requireUser();
  const { hiloId, mensajeId } = detenerRespuestaFaseSchema.parse(input);

  const ultimo = await obtenerUltimoMensajeFase(hiloId);
  if (ultimo?.id !== mensajeId || ultimo.de !== "equipo") throw new Error("Hugo ya terminó de contestar ese mensaje");

  const resultado = await agregarMensajeFase({
    id: crypto.randomUUID(),
    hiloId,
    de: "hugo",
    texto: RESPUESTA_DETENIDA,
    en: new Date().toISOString(),
    autor: null,
    respondeA: mensajeId,
    error: true,
  });
  if (resultado !== "agregado") throw new Error("Hugo ya terminó de contestar ese mensaje");
  refresh();
}

/**
 * Devuelve a como estaban los capítulos o requisitos que Hugo cambió con una
 * respuesta. Si volvió un capítulo, se vuelve a armar el PDF.
 */
export async function deshacerCambioDeHugo(input: z.input<typeof deshacerEdicionFaseSchema>) {
  const usuario = await requireUser();
  const { proyectoId, mensajeId } = deshacerEdicionFaseSchema.parse(input);

  const estado = await obtenerEstadoProyecto(proyectoId);
  if (!estado) throw new Error("Proyecto no encontrado");
  const cerrado = motivoProyectoCerrado(estado);
  if (cerrado) throw new Error(cerrado);

  const deshecho = await deshacerEdicionFase({ proyectoId, mensajeId, usuarioId: usuario.id });
  refresh();
  if (deshecho.resultado !== "deshecha") {
    throw new Error(
      deshecho.resultado === "no-aplica"
        ? "Este cambio ya no se puede deshacer. Espera a que Hugo termine de contestar."
        : "Hubo otro cambio, hay un armado en curso o la revisión terminó. No se sobrescribió nada.",
    );
  }

  await avisarEdicionDeshecha(proyectoId, mensajeId);
  const formulaciones = [...new Set(deshecho.revertidas.flatMap((e) => (e.tipo === "capitulo" ? [e.formulacionId] : [])))];
  if (formulaciones.length > 0) {
    await inngest.send(formulaciones.map((formulacionId) => formulacionEditada.create({ formulacionId })));
  }
  // El documento técnico muestra el modelo y el presupuesto: se pone al día con lo que volvió.
  if (deshecho.revertidas.some((e) => e.tipo === "modelo" || e.tipo === "presupuesto" || e.tipo === "armado")) await avisarDatosCambiados(proyectoId);
}

/**
 * Una persona confirma la propuesta que Hugo dejó como tarjeta: armar el
 * presupuesto, redactar, idear, aprobar o declarar listo. Se lanza con ella como
 * responsable, con las mismas revisiones que el botón de la página. Si un
 * control ya no pasa, la tarjeta queda con el motivo.
 */
export async function confirmarPropuestaDeHugo(input: z.input<typeof confirmarPropuestaFaseSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId, mensajeId, correcciones, modelo, esfuerzo } = confirmarPropuestaFaseSchema.parse(input);

  const estado = await obtenerEstadoProyecto(proyectoId);
  const cerrado = estado ? motivoProyectoCerrado(estado) : "Proyecto no encontrado.";
  if (cerrado) {
    refresh();
    return { error: cerrado };
  }

  const confirmada = await confirmarPropuestaFase({ proyectoId, mensajeId, usuarioId: usuario.id, correcciones });
  if (confirmada.resultado !== "confirmada") {
    refresh();
    return {
      error:
        confirmada.resultado === "vencida"
          ? "La conversación siguió después de esta propuesta. Pídele a Hugo que la proponga otra vez."
          : "Esta propuesta ya se confirmó o ya no está.",
    };
  }

  const { accion, hiloId } = confirmada;
  const resultado = await lanzarAccionFase({ proyectoId, hiloId, accion, autor: usuario.id, eleccion: { modelo, esfuerzo } });
  await anotarAccionMensaje(mensajeId, { ...accion, lanzada: resultado.lanzada, ...(resultado.lanzada ? {} : { motivo: resultado.motivo }) });
  refresh();
  return null;
}

/** Token para ver en vivo lo que Hugo escribe en un hilo de fase. */
export async function tokenHiloFase(hiloId: string) {
  await requireUser();
  const id = z.uuid().parse(hiloId);
  return getClientSubscriptionToken(inngest, { channel: canalHiloFase(id), topics: ["texto", "trabajo", "listo"] });
}

/** URL para subir un archivo que solo se le muestra a Hugo en un chat. No entra al expediente. */
export async function prepararAdjunto(input: z.input<typeof archivoSchema>) {
  await requireUser();
  const { proyectoId, nombre, mimeType } = archivoSchema.parse(input);
  if (!(await proyectoExiste(proyectoId))) throw new Error("Proyecto no encontrado");
  return crearUrlDeSubida(rutaAdjuntoChat(proyectoId, nombre), mimeType);
}

/** Registra el archivo recién subido. Queda a la espera del mensaje que lo envíe. */
export async function registrarAdjunto(input: z.input<typeof registrarAdjuntoSchema>): Promise<{ id: string; enExpediente: string | null }> {
  const usuario = await requireUser();
  const datos = registrarAdjuntoSchema.parse(input);
  if (!datos.storagePath.startsWith(prefijoAdjuntoChat(datos.proyectoId))) throw new Error("Ruta de archivo inválida");
  if (!(await proyectoExiste(datos.proyectoId))) throw new Error("Proyecto no encontrado");
  return registrarAdjuntoDelChat({ ...datos, subidoPor: usuario.id });
}

/** Pone en el expediente un archivo que se había adjuntado solo al chat: desde ahí ya es un soporte. */
export async function pasarAdjuntoAlExpediente(input: z.input<typeof pasarAdjuntoSchema>): Promise<{ error: string } | null> {
  const usuario = await requireUser();
  const { proyectoId, adjuntoId } = pasarAdjuntoSchema.parse(input);
  const resultado = await copiarAdjuntoAlExpediente({ proyectoId, adjuntoId, usuarioId: usuario.id });
  refresh();
  return resultado;
}
