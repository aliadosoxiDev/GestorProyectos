import type { EstadoIdeacion, EventoIdea, Ideacion, MensajeFase, MensajeHilo, MensajeIdea, PreguntaIdea, RespuestaIdea, ValidacionIdea } from "@/db/schema";
import { hugoContestando } from "./conversacion";
import { camposEditados } from "./domain/edicion";
import { ESCRITA_EN_CLAUDE } from "./domain/entrega";
import { ideacionEnProceso, ideacionVencida, PASOS_EN_PROCESO, pasoEnCurso } from "./domain/estados";
import { mensajeComunAIdea, mensajesDeIdeacion, mensajesPendientes } from "@/features/ideacion/mensajes-hilo";
import { PREGUNTA_NOTA } from "./domain/preguntas";

/** Lo que el hilo necesita de cada ideación: todo menos el informe de la investigación. */
export type IdeacionHilo = Omit<Ideacion, "investigacion" | "perfilValidado" | "calculos">;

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
      /** La tarea en curso, que cierra la traza mientras sigue. */
      enCurso: string | null;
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
      /** El perfil lo escribió Claude con una persona: Hugo solo lo validó. */
      enClaude: boolean;
      /** Campos que Hugo cambió después del dictamen, sin pasar otra vez por el validador. */
      editados: string[];
    }
  | { tipo: "error"; id: string; texto: string; detenida: boolean }
  /** La conversación sigue sobre una versión nueva de la idea, ideada en otro hilo. */
  | { tipo: "version"; id: string; nombre: string | null }
  | {
      tipo: "revision";
      id: string;
      en: Date;
      propio: boolean;
      aprobada: boolean;
      comentario: string | null;
      /** Es la revisión de la última versión de la idea: si la aprobó, lo que sigue es Estructuración. */
      vigente: boolean;
    }
  | {
      tipo: "mensaje";
      id: string;
      /** Null si se escribió antes de que hubiera una idea. */
      ideacionId: string | null;
      en: Date;
      mensaje: MensajeHilo;
      propio: boolean;
      /** Se pueden deshacer los cambios que hizo en la ficha. */
      deshacible: boolean;
      /** Quién deshizo esos cambios y cuándo. */
      deshecha: { en: Date; propia: boolean } | null;
      /** Es la última palabra del hilo: sus respuestas sugeridas siguen a la mano. */
      vigente: boolean;
    }
  /** Lo escrito en el mismo hilo cuando el proyecto ya estaba en otra etapa. */
  | { tipo: "posterior"; id: string; en: Date; mensaje: MensajeFase; propio: boolean }
  /** Hugo está contestando el último mensaje del equipo. */
  | { tipo: "pensando"; id: string; ideacionId: string | null; hiloId: string; mensajeId: string };

/** Lo que respondió el equipo en esta corrida: va al final de `respuestas`, después de lo heredado. */
function respuestasDeLaCorrida(i: IdeacionHilo, preguntas: PreguntaIdea[]): RespuestaIdea[] {
  const conNota = i.respuestas.at(-1)?.pregunta === PREGUNTA_NOTA;
  const cola = i.respuestas.slice(-(preguntas.length + (conNota ? 1 : 0)));
  const respondio = preguntas.every((p, n) => cola[n]?.pregunta === p.pregunta);
  return respondio ? cola : [];
}

/** El hilo que se arma: su id (null si el principal todavía no existe) y si es el principal. */
export type HiloActual = { id: string | null; principal: boolean };

/** Si la corrida se lanzó en este hilo. Las que no tienen hilo se ven en el principal. */
export function corridaEnHilo(i: Pick<IdeacionHilo, "hiloId">, hilo: HiloActual): boolean {
  return i.hiloId === null ? hilo.principal : i.hiloId === hilo.id;
}

/** Los mensajes de un hilo, en orden. */
export function mensajesDelHilo<M extends MensajeHilo>(mensajes: readonly M[], hilo: HiloActual): M[] {
  return hilo.id === null ? [] : mensajes.filter((m) => m.hiloId === hilo.id);
}

/**
 * Un hilo del agente ideador: las corridas que se lanzaron en él (lo que pidió
 * el equipo, lo que hizo Hugo y lo que salió) y sus mensajes, en el orden en
 * que pasó. `ideaciones` son todas las del proyecto y `mensajes`, los de todos
 * sus hilos, de lo más antiguo a lo más reciente: lo que pasa en otro hilo
 * decide si se puede deshacer o si una respuesta sigue vigente.
 */
export function armarHilo({
  ideaciones,
  mensajes,
  posteriores = [],
  hilo,
  usuarioId,
  ahora = new Date(),
}: {
  ideaciones: IdeacionHilo[];
  mensajes: MensajeHilo[];
  /** Los mensajes de la tabla común, de todos los hilos: los de Ideación de ahora y los de las etapas siguientes. */
  posteriores?: readonly MensajeFase[];
  hilo: HiloActual;
  usuarioId: string;
  ahora?: Date;
}): ItemHilo[] {
  const porId = new Map(ideaciones.map((i) => [i.id, i]));
  const ultimaId = ideaciones.at(-1)?.id;
  // Ideaciones de las que Hugo lanzó otra versión desde un hilo.
  const ajustadasDesdeHilo = new Set(ideaciones.flatMap((i) => (i.origen === "hilo" && i.basadaEn ? [i.basadaEn] : [])));
  // Rehacer la idea con indicaciones las guarda dos veces: como ajuste de la anterior y como pedido de la nueva. Se ve el pedido.
  const ajusteEnElPedido = new Set(
    ideaciones.flatMap((i) => {
      const comentario = i.basadaEn && porId.get(i.basadaEn)?.comentarioRevision;
      return comentario && i.origen === "equipo" && corridaEnHilo(i, hilo) && i.indicaciones?.includes(comentario) ? [i.basadaEn] : [];
    }),
  );
  // Mientras Hugo contesta en cualquier hilo no se deshace: su respuesta guarda la ficha que leyó.
  const todos = [...mensajes, ...posteriores.map(mensajeComunAIdea)];
  const alguienContestando = mensajesPendientes(todos, ahora).length > 0;

  // Cada entrada lleva su fecha y se ordena al final. Una corrida es un bloque: sus partes van juntas.
  const entradas: { en: Date; items: ItemHilo[] }[] = [];

  for (const [n, i] of ideaciones.entries()) {
    if (!corridaEnHilo(i, hilo)) continue;
    const bloque: ItemHilo[] = [];
    const base = i.basadaEn ? porId.get(i.basadaEn) : undefined;
    // Los ajustes ya se ven en la revisión o en el mensaje de Hugo que los lanzó: no se repiten como pedido.
    // Tampoco la que Hugo propuso y el equipo confirmó: está en su tarjeta, aunque sea la primera.
    const vieneDeAjustes = i.origen === "hilo" || (i.origen !== "equipo" && base !== undefined);
    if (!vieneDeAjustes) {
      bloque.push({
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
    bloque.push({
      tipo: "trabajo",
      id: `${i.id}:trabajo`,
      activo,
      paso: activo ? PASOS_EN_PROCESO[i.estado as keyof typeof PASOS_EN_PROCESO] : null,
      enCurso: activo ? pasoEnCurso(i.estado, i.rondas, i.traza) : null,
      eventos: i.traza,
      busquedasWeb: i.busquedasWeb,
      rondas: i.rondas,
      validacion: i.validacion,
    });

    if (i.preguntas && i.preguntas.length > 0) {
      bloque.push({
        tipo: "preguntas",
        id: `${i.id}:preguntas`,
        ideacionId: i.id,
        preguntas: i.preguntas,
        respuestas: i.estado === "esperando_respuestas" && !vencida ? null : respuestasDeLaCorrida(i, i.preguntas),
      });
    }

    if (vencida) {
      bloque.push({ tipo: "error", id: `${i.id}:error`, texto: "Hugo dejó de avanzar hace más de una hora.", detenida: true });
    } else if (i.estado === "fallida") {
      bloque.push({ tipo: "error", id: `${i.id}:error`, texto: i.error ?? "Ocurrió un error inesperado.", detenida: false });
    } else if (i.perfil && i.validacion) {
      bloque.push({
        tipo: "resultado",
        id: `${i.id}:resultado`,
        nombre: i.perfil.nombre,
        validacion: i.validacion,
        rondas: i.rondas,
        enRevision: i.estado === "esperando_revision",
        enClaude: i.modelo === ESCRITA_EN_CLAUDE,
        editados: camposEditados(mensajesDeIdeacion(todos, i.id)),
      });
    }
    entradas.push({ en: i.createdAt, items: bloque });

    // Un ajuste que ya se lee en el mensaje de Hugo o en el pedido de la versión nueva: la revisión no se repite.
    if (i.revisadaEn && (i.estado === "aprobada" || (i.estado === "rechazada" && !ajustadasDesdeHilo.has(i.id) && !ajusteEnElPedido.has(i.id)))) {
      entradas.push({
        en: i.revisadaEn,
        items: [
          {
            tipo: "revision",
            id: `${i.id}:revision`,
            en: i.revisadaEn,
            propio: i.revisadaPor === usuarioId,
            aprobada: i.estado === "aprobada",
            comentario: i.comentarioRevision,
            vigente: i.id === ultimaId,
          },
        ],
      });
    }
  }

  const propios = mensajesDelHilo(mensajes, hilo);
  let versionAnterior: string | null = null;
  /** Si la conversación pasa a otra versión que no se ideó en este hilo, se dice cuál. */
  const marcarVersion = (m: { id: string; en: string; ideacionId?: string | null }) => {
    const i = m.ideacionId ? porId.get(m.ideacionId) : undefined;
    if (versionAnterior !== null && m.ideacionId !== versionAnterior && i && !corridaEnHilo(i, hilo)) {
      entradas.push({ en: new Date(m.en), items: [{ tipo: "version", id: `${m.id}:version`, nombre: i.perfil?.nombre ?? null }] });
    }
    versionAnterior = m.ideacionId ?? null;
  };
  for (const m of propios) {
    const i = m.ideacionId ? porId.get(m.ideacionId) : undefined;
    marcarVersion(m);
    entradas.push({
      en: new Date(m.en),
      items: [
        {
          tipo: "mensaje",
          id: m.id,
          ideacionId: m.ideacionId,
          en: new Date(m.en),
          mensaje: m,
          propio: m.autor === usuarioId,
          deshacible: i?.estado === "esperando_revision" && !alguienContestando && Boolean(m.edicion?.length) && !m.deshecha,
          deshecha: m.deshecha ? { en: new Date(m.deshecha.en), propia: m.deshecha.por === usuarioId } : null,
          vigente: false,
        },
      ],
    });
  }

  for (const m of posteriores) {
    if (m.hiloId !== hilo.id) continue;
    if (m.etapa === "ideacion") marcarVersion(m);
    entradas.push({ en: new Date(m.en), items: [{ tipo: "posterior", id: m.id, en: new Date(m.en), mensaje: m, propio: m.autor === usuarioId }] });
  }

  // Orden estable por fecha: lo que pasó a la vez queda como se agregó.
  const items = entradas
    .map((e, k) => ({ ...e, k }))
    .sort((a, b) => a.en.getTime() - b.en.getTime() || a.k - b.k)
    .flatMap((e) => e.items);

  // Las respuestas sugeridas siguen a la mano si la última palabra del hilo es de Hugo sobre la idea actual,
  // o de antes de idear mientras no hay una idea propuesta.
  const ultima = ideaciones.at(-1);
  const propuesta = ultima?.perfil && (ultima.estado === "esperando_revision" || ultima.estado === "aprobada");
  const sobre = propuesta ? ultimaId : null;
  const ultimo = items.at(-1);
  if (ultimo?.tipo === "mensaje" && ultimo.mensaje.de === "hugo" && !ultimo.mensaje.error && ultimo.ideacionId === sobre) {
    ultimo.vigente = true;
  }

  const pendiente = propios.at(-1);
  if (pendiente && hugoContestando(propios, ahora)) {
    items.push({ tipo: "pensando", id: `${pendiente.id}:pensando`, ideacionId: pendiente.ideacionId, hiloId: pendiente.hiloId, mensajeId: pendiente.id });
  }
  return items;
}

/** Qué hace el compositor del hilo según la última ideación. */
export type ModoCompositor = "idear" | "trabajando" | "pensando" | "preguntas" | "preguntas_en_otro_hilo" | "revision" | "conversar" | "cerrado";

/**
 * - idear: no hay idea, o falló. Lo escrito va a Hugo como pregunta y el botón Idear lanza una ideación con lo escrito como indicaciones.
 * - revision y conversar: lo escrito va a Hugo, que responde o lanza un ajuste. En revisión además se puede aprobar.
 * - preguntas: lo escrito responde las preguntas de Hugo. Si las hizo en otro hilo, se responden allá.
 * - trabajando y pensando: Hugo está en una corrida o contestando un mensaje de este hilo.
 */
export function modoCompositor({
  ultima,
  mensajes,
  hilo,
  editable,
  ahora = new Date(),
}: {
  ultima: Pick<IdeacionHilo, "estado" | "updatedAt" | "preguntas" | "perfil" | "hiloId"> | undefined;
  /** Los mensajes de este hilo. */
  mensajes: MensajeIdea[];
  hilo: HiloActual;
  editable: boolean;
  ahora?: Date;
}): ModoCompositor {
  if (!editable) return "cerrado";
  if (!ultima || ideacionVencida(ultima, ahora)) return hugoContestando(mensajes, ahora) ? "pensando" : "idear";
  const estado: EstadoIdeacion = ultima.estado;
  if (estado === "esperando_respuestas" && ultima.preguntas) return corridaEnHilo(ultima, hilo) ? "preguntas" : "preguntas_en_otro_hilo";
  if (ideacionEnProceso(estado)) return "trabajando";
  if (hugoContestando(mensajes, ahora)) return "pensando";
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
