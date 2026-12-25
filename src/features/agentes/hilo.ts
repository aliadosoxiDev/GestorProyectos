import type { AccionFase, FaseHilo, MensajeFase, MensajeHilo } from "@/db/schema";
import { armarHilo, mensajesDelHilo, modoCompositor, type HiloActual, type IdeacionHilo, type ItemHilo, type ModoCompositor } from "@/features/ideacion/hilo";
import { esperaConfirmacion } from "./domain/propuestas";
import { esperaRespuesta } from "./mensajes";

/** Lo que se muestra en un hilo de fase, en orden. */
export type ItemHiloFase =
  | {
      tipo: "mensaje";
      id: string;
      mensaje: MensajeFase;
      /** Lo escribió quien está mirando. */
      propio: boolean;
      en: Date;
      /** La última respuesta de Hugo: solo ella muestra sus respuestas sugeridas. */
      vigente: boolean;
    }
  /** Hugo está contestando este mensaje del equipo. */
  | { tipo: "pensando"; id: string; hiloId: string; mensajeId: string };

/** Una entrada del chat del proyecto: lo de Ideación, lo de las otras etapas y dónde se pasó de una a otra. */
export type ItemHiloProyecto =
  | { origen: "idea"; id: string; item: ItemHilo }
  | { origen: "fase"; id: string; item: ItemHiloFase }
  | { origen: "etapa"; id: string; etapa: FaseHilo };

/** Qué hace el compositor. Fuera de Ideación solo espera a Hugo o le manda un mensaje, y nunca se cierra. */
export type ModoChat = Exclude<ModoCompositor, "cerrado">;

/** En qué modo está el chat. En Ideación manda la corrida de la idea: mientras trabaja o pregunta, no se conversa. */
export function modoDelChat({
  fase,
  ultima,
  hilo,
  contestando,
  ahora = new Date(),
}: {
  fase: FaseHilo;
  /** La última corrida de la idea. */
  ultima: IdeacionHilo | undefined;
  hilo: HiloActual;
  /** Hugo está contestando en este hilo. */
  contestando: boolean;
  ahora?: Date;
}): ModoChat {
  const deIdea = fase === "ideacion" ? modoCompositor({ ultima, mensajes: [], hilo, editable: true, ahora }) : "conversar";
  if (deIdea === "trabajando" || deIdea === "preguntas" || deIdea === "preguntas_en_otro_hilo") return deIdea;
  return contestando || deIdea === "cerrado" ? "pensando" : deIdea;
}

/** Si en ese modo se le puede escribir a Hugo. */
export const sePuedeEscribir = (modo: ModoChat) => modo === "idear" || modo === "revision" || modo === "conversar";

/** Los mensajes de un hilo, en el orden en que se escribieron. Sin hilo (el principal aún no existe), ninguno. */
export function mensajesDeHiloFase(mensajes: readonly MensajeFase[], hiloId: string | null): MensajeFase[] {
  return hiloId ? mensajes.filter((m) => m.hiloId === hiloId) : [];
}

export function armarHiloFase({
  mensajes,
  usuarioId,
  ahora = new Date(),
}: {
  /** Los mensajes del hilo abierto. */
  mensajes: readonly MensajeFase[];
  usuarioId: string;
  ahora?: Date;
}): ItemHiloFase[] {
  const ultimo = mensajes.at(-1);
  const items: ItemHiloFase[] = mensajes.map((m) => ({
    tipo: "mensaje",
    id: m.id,
    mensaje: m,
    propio: m.de === "equipo" && m.autor === usuarioId,
    en: new Date(m.en),
    vigente: m === ultimo && m.de === "hugo" && !m.error,
  }));
  if (ultimo && esperaRespuesta(ultimo, ahora)) items.push({ tipo: "pensando", id: `${ultimo.id}:pensando`, hiloId: ultimo.hiloId, mensajeId: ultimo.id });
  return items;
}

/**
 * El chat entero, desde la primera pregunta en Ideación: las corridas y los
 * mensajes de la idea como se ven allá y, en su lugar por fecha, lo de las
 * otras etapas. Una línea marca cada cambio de etapa.
 */
export function armarHiloProyecto({
  ideaciones,
  mensajesIdea,
  mensajes,
  hilo,
  faseHilo,
  usuarioId,
  ahora = new Date(),
}: {
  ideaciones: IdeacionHilo[];
  /** Los mensajes de Ideación de todos los hilos. */
  mensajesIdea: MensajeHilo[];
  /** Los de la tabla común, de todos los hilos: la idea puede cambiar desde otro. */
  mensajes: readonly MensajeFase[];
  hilo: HiloActual;
  /** La etapa en que se abrió el hilo: vale para los mensajes de antes de guardar la suya. */
  faseHilo: FaseHilo;
  usuarioId: string;
  ahora?: Date;
}): ItemHiloProyecto[] {
  const deFase = armarHiloFase({ mensajes: mensajesDeHiloFase(mensajes, hilo.id), usuarioId, ahora });
  const porId = new Map(deFase.map((i) => [i.id, i]));
  const aprobadasConTarjeta = new Set(
    mensajes.flatMap((m) => (m.accion?.tipo === "aprobar_idea" && m.accion.lanzada && m.ideacionId ? [`${m.ideacionId}:revision`] : [])),
  );
  const items: ItemHiloProyecto[] = [];
  let anterior: FaseHilo | null = null;
  const agregar = (nuevo: Exclude<ItemHiloProyecto, { origen: "etapa" }>, etapa: FaseHilo) => {
    if (anterior !== null && etapa !== anterior) items.push({ origen: "etapa", id: `${nuevo.id}:etapa`, etapa });
    anterior = etapa;
    items.push(nuevo);
  };

  for (const item of armarHilo({ ideaciones, mensajes: mensajesIdea, posteriores: mensajes, hilo, usuarioId, ahora })) {
    if (item.tipo !== "posterior") {
      // Aprobada con la tarjeta, la nota la escribió Hugo y ya se leyó en ella: no va como mensaje de la persona.
      if (item.tipo === "revision" && item.aprobada && aprobadasConTarjeta.has(item.id)) item.comentario = null;
      agregar({ origen: "idea", id: item.id, item }, "ideacion");
      continue;
    }
    const propio = porId.get(item.id);
    if (propio) agregar({ origen: "fase", id: item.id, item: propio }, item.mensaje.etapa ?? faseHilo);
  }
  // Si después de la última respuesta hubo una corrida o una decisión sobre la idea, lo que sugería ya no aplica.
  const vieja = items.findIndex((i, n) => i.origen === "fase" && i.item.tipo === "mensaje" && i.item.vigente && n < items.length - 1);
  const vencida = items[vieja];
  if (vencida?.origen === "fase" && vencida.item.tipo === "mensaje") items[vieja] = { ...vencida, item: { ...vencida.item, vigente: false } };
  const pensando = deFase.at(-1);
  if (pensando?.tipo === "pensando") items.push({ origen: "fase", id: pensando.id, item: pensando });
  return items;
}

/** Lo que Hugo propuso en su última respuesta y espera que alguien confirme, o null. */
export function propuestaVigente(items: readonly ItemHiloProyecto[]): AccionFase | null {
  const ultimo = items.at(-1);
  if (ultimo?.origen !== "fase" || ultimo.item.tipo !== "mensaje" || !ultimo.item.vigente) return null;
  const { accion } = ultimo.item.mensaje;
  return accion && esperaConfirmacion(accion) ? accion.tipo : null;
}

/** El mensaje del equipo que Hugo contesta en el hilo, si lo hay, y si se escribió en Ideación: se detiene por otro lado. */
export function contestandoEnHilo({
  mensajesIdea,
  mensajes,
  hilo,
  ahora = new Date(),
}: {
  mensajesIdea: readonly MensajeHilo[];
  mensajes: readonly MensajeFase[];
  hilo: HiloActual;
  ahora?: Date;
}): { hiloId: string; mensajeId: string; enIdeacion: boolean } | null {
  const deIdea = mensajesDelHilo(mensajesIdea, hilo).at(-1);
  const deFase = mensajes.at(-1);
  const enIdeacion = deIdea !== undefined && (!deFase || deIdea.en > deFase.en);
  const ultimo = enIdeacion ? deIdea : deFase;
  return ultimo && esperaRespuesta(ultimo, ahora) ? { hiloId: ultimo.hiloId, mensajeId: ultimo.id, enIdeacion } : null;
}
