import type { EstadoIdeacion, EventoIdea, MensajeIdea, Ideacion, PreguntaIdea, RespuestaIdea, ValidacionIdea } from "@/db/schema";
import { hugoContestando } from "./conversacion";
import { camposEditados } from "./edicion";
import { ideacionEnProceso, ideacionVencida, PASOS_EN_PROCESO } from "./estados";
import { PREGUNTA_NOTA } from "./preguntas";

/** Lo que el hilo necesita de cada ideación: todo menos el informe de la investigación. */
export type IdeacionHilo = Omit<Ideacion, "investigacion">;

/**
 * Una entrada del hilo del agente ideador: lo que pidió el equipo, lo que hizo
 * Hugo y lo que salió, en el orden en que pasó.
 */
export type ItemHilo =
  | { tipo: "pedido"; id: string; en: Date; propio: boolean; texto: string | null; nueva: boolean }
  | {
      tipo: "trabajo";
      id: string;
      /** Si Hugo sigue en esta corrida. */
      activo: boolean;
      /** Qué hace ahora, si sigue. */
      paso: string | null;
      eventos: EventoIdea[];
      /** Para corridas anteriores a la traza: lo que se sabe por los totales. */
      busquedasWeb: number;
      rondas: number;
      validacion: ValidacionIdea | null;
    }
  | {
      tipo: "preguntas";
      id: string;
      ideacionId: string;
      preguntas: PreguntaIdea[];
      /** Null mientras esperan respuesta. Vacío si nunca se respondieron. */
      respuestas: RespuestaIdea[] | null;
    }
  | {
      tipo: "resultado";
      id: string;
      nombre: string;
      validacion: ValidacionIdea;
      rondas: number;
      enRevision: boolean;
      /** Campos que Hugo cambió después del dictamen, sin pasar otra vez por el validador. */
      editados: string[];
    }
  | { tipo: "error"; id: string; texto: string; detenida: boolean }
  | { tipo: "revision"; id: string; en: Date; propio: boolean; aprobada: boolean; comentario: string | null }
  | {
      tipo: "mensaje";
      id: string;
      ideacionId: string;
      en: Date;
      mensaje: MensajeIdea;
      propio: boolean;
      /** Se pueden deshacer los cambios que hizo en la ficha. */
      deshacible: boolean;
      /** Quién deshizo esos cambios y cuándo. */
      deshecha: { en: Date; propia: boolean } | null;
      /** Es la última palabra del hilo: sus respuestas sugeridas siguen a la mano. */
      vigente: boolean;
    }
  /** Hugo está contestando el último mensaje del equipo. */
  | { tipo: "pensando"; id: string; ideacionId: string; mensajeId: string };

/** Lo que respondió el equipo en esta corrida: va al final de `respuestas`, después de lo heredado. */
function respuestasDeLaCorrida(i: IdeacionHilo, preguntas: PreguntaIdea[]): RespuestaIdea[] {
  const conNota = i.respuestas.at(-1)?.pregunta === PREGUNTA_NOTA;
  const cola = i.respuestas.slice(-(preguntas.length + (conNota ? 1 : 0)));
  const respondio = preguntas.every((p, n) => cola[n]?.pregunta === p.pregunta);
  return respondio ? cola : [];
}

/** El hilo completo del agente ideador a partir de las ideaciones del proyecto, de la más antigua a la más reciente. */
export function armarHilo(ideaciones: IdeacionHilo[], usuarioId: string, ahora = new Date()): ItemHilo[] {
  const items: ItemHilo[] = [];
  const porId = new Map(ideaciones.map((i) => [i.id, i]));
  // Ideaciones de las que Hugo lanzó otra versión desde el hilo.
  const ajustadasDesdeHilo = new Set(ideaciones.flatMap((i) => (i.origen === "hilo" && i.basadaEn ? [i.basadaEn] : [])));

  for (const [n, i] of ideaciones.entries()) {
    const base = i.basadaEn ? porId.get(i.basadaEn) : undefined;
    // Los ajustes ya se ven en la revisión o en el hilo de la idea anterior: no se repiten como pedido.
    const vieneDeAjustes = i.origen !== "equipo" && base !== undefined;
    if (!vieneDeAjustes) {
      items.push({
        tipo: "pedido",
        id: `${i.id}:pedido`,
        en: i.createdAt,
        propio: i.iniciadaPor === usuarioId,
        texto: i.indicaciones,
        nueva: n > 0,
      });
    }

    const vencida = ideacionVencida(i, ahora);
    const activo = ideacionEnProceso(i.estado) && i.estado !== "esperando_respuestas" && !vencida;
    items.push({
      tipo: "trabajo",
      id: `${i.id}:trabajo`,
      activo,
      paso: activo ? PASOS_EN_PROCESO[i.estado as keyof typeof PASOS_EN_PROCESO] : null,
      eventos: i.traza,
      busquedasWeb: i.busquedasWeb,
      rondas: i.rondas,
      validacion: i.validacion,
    });

    if (i.preguntas && i.preguntas.length > 0) {
      items.push({
        tipo: "preguntas",
        id: `${i.id}:preguntas`,
        ideacionId: i.id,
        preguntas: i.preguntas,
        respuestas: i.estado === "esperando_respuestas" && !vencida ? null : respuestasDeLaCorrida(i, i.preguntas),
      });
    }

    if (vencida) {
      items.push({ tipo: "error", id: `${i.id}:error`, texto: "Hugo dejó de avanzar hace más de una hora.", detenida: true });
    } else if (i.estado === "fallida") {
      items.push({ tipo: "error", id: `${i.id}:error`, texto: i.error ?? "Ocurrió un error inesperado.", detenida: false });
    } else if (i.perfil && i.validacion) {
      items.push({
        tipo: "resultado",
        id: `${i.id}:resultado`,
        nombre: i.perfil.nombre,
        validacion: i.validacion,
        rondas: i.rondas,
        enRevision: i.estado === "esperando_revision",
        editados: camposEditados(i.conversacion),
      });
    }

    // Mensajes y revisión van por fecha: se puede conversar antes y después de aprobar.
    const contestando = hugoContestando(i.conversacion, ahora);
    const ultimaIdeacion = n === ideaciones.length - 1;
    const posteriores: Extract<ItemHilo, { tipo: "mensaje" | "revision" }>[] = i.conversacion.map((m, k) => ({
      tipo: "mensaje",
      id: m.id,
      ideacionId: i.id,
      en: new Date(m.en),
      mensaje: m,
      propio: m.autor === usuarioId,
      // Mientras Hugo contesta no se deshace: su respuesta reescribe el perfil entero.
      deshacible: i.estado === "esperando_revision" && !contestando && Boolean(m.edicion?.length) && !m.deshecha,
      deshecha: m.deshecha ? { en: new Date(m.deshecha.en), propia: m.deshecha.por === usuarioId } : null,
      vigente: ultimaIdeacion && k === i.conversacion.length - 1 && m.de === "hugo" && !m.error,
    }));
    // Un ajuste que Hugo lanzó desde el hilo ya se lee en su mensaje: la revisión no se repite.
    if (i.revisadaEn && (i.estado === "aprobada" || (i.estado === "rechazada" && !ajustadasDesdeHilo.has(i.id)))) {
      posteriores.push({
        tipo: "revision",
        id: `${i.id}:revision`,
        en: i.revisadaEn,
        propio: i.revisadaPor === usuarioId,
        aprobada: i.estado === "aprobada",
        comentario: i.comentarioRevision,
      });
    }
    items.push(...posteriores.sort((a, b) => a.en.getTime() - b.en.getTime()));
    const pendiente = i.conversacion.at(-1);
    if (pendiente && contestando) {
      items.push({ tipo: "pensando", id: `${i.id}:pensando`, ideacionId: i.id, mensajeId: pendiente.id });
    }
  }
  return items;
}

/** Qué hace el compositor del hilo según la última ideación. */
export type ModoCompositor = "idear" | "trabajando" | "pensando" | "preguntas" | "revision" | "conversar" | "cerrado";

/**
 * - idear: el botón Idear lanza una ideación con lo escrito como indicaciones (no hay idea, o falló). Enter no la lanza.
 * - revision y conversar: lo escrito va a Hugo, que responde o lanza un ajuste. En revisión además se puede aprobar.
 * - preguntas: lo escrito responde las preguntas de Hugo.
 * - trabajando y pensando: Hugo está en una corrida o contestando un mensaje.
 */
export function modoCompositor(
  ultima: Pick<IdeacionHilo, "estado" | "updatedAt" | "preguntas" | "perfil" | "conversacion"> | undefined,
  editable: boolean,
  ahora = new Date(),
): ModoCompositor {
  if (!editable) return "cerrado";
  if (!ultima || ideacionVencida(ultima, ahora)) return "idear";
  const estado: EstadoIdeacion = ultima.estado;
  if (estado === "esperando_respuestas" && ultima.preguntas) return "preguntas";
  if (ideacionEnProceso(estado)) return "trabajando";
  if (hugoContestando(ultima.conversacion, ahora)) return "pensando";
  if (estado === "esperando_revision") return "revision";
  if (estado === "aprobada" && ultima.perfil) return "conversar";
  return "idear";
}

/** Resumen de una línea de lo que hizo Hugo en una corrida. */
export function resumenTrabajo(item: Extract<ItemHilo, { tipo: "trabajo" }>): string {
  const partes: string[] = [];
  const investigacion = item.eventos.find((e) => e.tipo === "investigacion");
  const busquedas = investigacion?.consultas.length ?? item.busquedasWeb;
  if (investigacion?.reutilizada) partes.push("investigación anterior");
  else if (busquedas > 0) partes.push(`${busquedas} ${busquedas === 1 ? "búsqueda" : "búsquedas"}`);

  const leidos = new Set(item.eventos.flatMap((e) => (e.tipo === "lectura" ? [...e.documentos, ...e.referencia] : [])));
  if (leidos.size > 0) partes.push(`${leidos.size} ${leidos.size === 1 ? "documento" : "documentos"}`);

  const validaciones = item.eventos.filter((e) => e.tipo === "validacion").length || (item.validacion ? item.rondas : 0);
  if (validaciones > 0) partes.push(validaciones === 1 ? "1 validación" : `${validaciones} validaciones`);

  if (partes.length === 0) return item.activo ? "Trabajando" : "Sin actividad registrada";
  const ultimo = partes.pop()!;
  return partes.length > 0 ? `${partes.join(", ")} y ${ultimo}` : ultimo;
}
