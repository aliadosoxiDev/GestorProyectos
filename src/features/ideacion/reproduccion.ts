import type { MensajeIdea, PerfilIdea } from "@/db/schema";
import { esCampoEditable, leerCampo, type CampoEditable } from "./edicion";

/**
 * Cómo se ve en la ficha una edición de Hugo: su orbe viaja hasta el campo,
 * marca el texto anterior como seleccionado y escribe el nuevo a su ritmo,
 * sin importar si el modelo lo mandó de golpe o letra por letra. Es una
 * máquina pura: el componente la avanza en cada cuadro y la dibuja.
 */

/** Lo que Hugo quiere dejar en un campo. `antes` llega con la respuesta guardada. */
export type ObjetivoEdicion = { campo: CampoEditable; indice: number | null; texto: string; antes: string | null };

/** De dónde sale la edición: lo que Hugo va escribiendo en vivo o su respuesta ya guardada. */
export type FuenteEdicion = {
  /** Id del mensaje del equipo que responde: identifica la edición. */
  clave: string;
  objetivos: ObjetivoEdicion[];
  /** Hugo terminó de escribir los cambios. */
  final: boolean;
  /** La respuesta ya está guardada: los cambios son los que quedaron en el perfil. */
  confirmada: boolean;
};

type Paso = {
  campo: CampoEditable;
  indice: number | null;
  antes: string;
  objetivo: string;
  /** Letras ya escritas, con fracción para avanzar parejo entre cuadros. */
  avance: number;
  hecho: boolean;
};

export type Fase = "volando" | "seleccion" | "escribiendo" | "pausa" | "espera" | "cierre";

export type Maquina = {
  clave: string;
  pasos: Paso[];
  fase: Fase;
  /** Cuándo empezó la fase (ms, del reloj del cuadro). */
  desde: number;
  /** Cuadro anterior, para medir cuánto escribir. */
  ultimo: number;
  final: boolean;
  confirmada: boolean;
};

/** Duraciones en milisegundos. */
export const TIEMPOS = {
  /** El orbe viaja hasta el campo. */
  volando: 850,
  /** El texto anterior se ve seleccionado antes de reemplazarlo. */
  seleccion: 500,
  /** Respiro entre un campo y el siguiente. */
  pausa: 450,
  /** El resaltado se apaga y el orbe se va. */
  cierre: 1600,
  /** Si la respuesta guardada no llega, la edición se suelta. */
  espera: 12_000,
} as const;

/** Letras por segundo al escribir: un texto largo acelera para no pasar de `MAX_ESCRITURA_S`. */
const LETRAS_POR_SEGUNDO = 38;
const MAX_ESCRITURA_S = 4;

const mismaPosicion = (a: { campo: string; indice: number | null }, b: { campo: string; indice: number | null }) =>
  a.campo === b.campo && a.indice === b.indice;

function prefijoComun(a: string, b: string) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

const actual = (m: Maquina) => m.pasos.findIndex((p) => !p.hecho);

/**
 * Lleva a la máquina lo que trae la fuente. Una edición nueva empieza desde
 * el orbe volando. La misma edición actualiza los textos sin perder lo ya
 * escrito. Una respuesta guardada sin cambios suelta la edición (null).
 */
export function sincronizar(
  maquina: Maquina | null,
  fuente: FuenteEdicion,
  perfilAntes: PerfilIdea,
  ahora: number,
  instantaneo = false,
): Maquina | null {
  if (fuente.objetivos.length === 0) return fuente.confirmada || !maquina || maquina.clave !== fuente.clave ? null : maquina;

  const previa = maquina?.clave === fuente.clave ? maquina : null;
  const enCurso = previa ? previa.pasos[actual(previa)] : undefined;
  const pasos = fuente.objetivos.map((o): Paso => {
    const existente = previa?.pasos.find((p) => mismaPosicion(p, o));
    if (existente) {
      const avance = Math.min(existente.avance, prefijoComun(existente.objetivo, o.texto));
      return { ...existente, objetivo: o.texto, avance, hecho: existente.hecho && avance >= o.texto.length };
    }
    const antes = o.antes ?? leerCampo(perfilAntes, o.campo, o.indice) ?? "";
    return { campo: o.campo, indice: o.indice, antes, objetivo: o.texto, avance: instantaneo ? o.texto.length : 0, hecho: instantaneo };
  });

  const base = { clave: fuente.clave, pasos, final: fuente.final, confirmada: fuente.confirmada };
  if (!previa) return { ...base, fase: instantaneo ? "pausa" : "volando", desde: ahora, ultimo: ahora };

  // Si cambió el campo que tocaba escribir (la respuesta guardada no trajo uno), el orbe va al nuevo.
  const siguiente = pasos.find((p) => !p.hecho);
  const cambioDeCampo = enCurso && siguiente && !mismaPosicion(enCurso, siguiente);
  const reabierta = previa.fase === "cierre" && siguiente;
  if (cambioDeCampo || reabierta) return { ...previa, ...base, fase: "volando", desde: ahora };
  return { ...previa, ...base };
}

/** Avanza la máquina al cuadro `ahora`. Null cuando la edición terminó. */
export function avanzar(m: Maquina, ahora: number): Maquina | null {
  const dt = Math.max(0, ahora - m.ultimo);
  const pasado = ahora - m.desde;
  const con = (cambios: Partial<Maquina>): Maquina => ({ ...m, ultimo: ahora, ...cambios });
  const i = actual(m);

  if (i === -1) {
    if (m.final && m.confirmada) {
      if (m.fase !== "cierre") return con({ fase: "cierre", desde: ahora });
      return pasado >= TIEMPOS.cierre ? null : con({});
    }
    if (m.fase !== "espera") return con({ fase: "espera", desde: ahora });
    return pasado >= TIEMPOS.espera ? null : con({});
  }

  const paso = m.pasos[i];
  switch (m.fase) {
    case "espera":
    case "cierre":
      return con({ fase: "volando", desde: ahora });
    case "volando":
      if (pasado < TIEMPOS.volando) return con({});
      return con({ fase: paso.antes ? "seleccion" : "escribiendo", desde: ahora });
    case "seleccion":
      return pasado < TIEMPOS.seleccion ? con({}) : con({ fase: "escribiendo", desde: ahora });
    case "pausa":
      return pasado < TIEMPOS.pausa ? con({}) : con({ fase: "volando", desde: ahora });
    case "escribiendo": {
      const largo = paso.objetivo.length;
      const velocidad = Math.max(LETRAS_POR_SEGUNDO, largo / MAX_ESCRITURA_S);
      const avance = Math.min(largo, paso.avance + (dt / 1000) * velocidad);
      // Termina el campo cuando escribió todo y Hugo ya no lo va a alargar.
      const hecho = avance >= largo && (m.final || i < m.pasos.length - 1);
      const pasos = m.pasos.map((p, n) => (n === i ? { ...p, avance, hecho } : p));
      return hecho ? con({ pasos, fase: "pausa", desde: ahora }) : con({ pasos });
    }
  }
}

/** Cómo se ve un campo: el texto que muestra y en qué momento de la edición está. */
export type EstadoCampo = "pendiente" | "destino" | "seleccion" | "escribiendo" | "hecho" | "cierre";

export type VistaEdicion = {
  /** El campo donde está el orbe. Null si espera o cierra. */
  activo: { campo: CampoEditable; indice: number | null } | null;
  cierre: boolean;
  campos: { campo: CampoEditable; indice: number | null; texto: string; estado: EstadoCampo }[];
};

export function vistaDe(m: Maquina): VistaEdicion {
  const i = actual(m);
  const enCurso = i !== -1 && (m.fase === "volando" || m.fase === "seleccion" || m.fase === "escribiendo");
  return {
    activo: enCurso ? { campo: m.pasos[i].campo, indice: m.pasos[i].indice } : null,
    cierre: m.fase === "cierre",
    campos: m.pasos.map((p, n) => {
      const { campo, indice } = p;
      if (p.hecho) return { campo, indice, texto: p.objetivo, estado: m.fase === "cierre" ? "cierre" : "hecho" };
      if (n !== i || !enCurso) return { campo, indice, texto: p.antes, estado: "pendiente" };
      if (m.fase === "volando") return { campo, indice, texto: p.antes, estado: "destino" };
      if (m.fase === "seleccion") return { campo, indice, texto: p.antes, estado: "seleccion" };
      return { campo, indice, texto: p.objetivo.slice(0, Math.floor(p.avance)), estado: "escribiendo" };
    }),
  };
}

/** Ids de los mensajes del equipo que Hugo contestó con una edición. */
export function clavesEditadas(mensajes: MensajeIdea[]): string[] {
  return mensajes.flatMap((m) => (m.de === "hugo" && m.edicion?.length && m.respondeA ? [m.respondeA] : []));
}

/**
 * La edición que hay que mostrar ahora: lo que Hugo va escribiendo en vivo
 * para el mensaje que contesta, o su respuesta guardada más reciente si es
 * nueva (no estaba al abrir la página). Una respuesta guardada sin cambios
 * llega con objetivos vacíos para soltar la edición que se estaba mostrando.
 * `mensajes` son los de la idea en todos los hilos, en orden.
 */
export function fuenteDeEdicion({
  mensajes,
  vistas,
  pendiente,
  enVivo,
}: {
  mensajes: MensajeIdea[];
  /** Ediciones que ya estaban al abrir la página: no se repiten. */
  vistas: ReadonlySet<string>;
  /** Mensaje del equipo que Hugo está contestando. */
  pendiente: string | null;
  enVivo: { cambios: { campo: string; indice: number | null; texto: string }[]; listo: boolean };
}): FuenteEdicion | null {
  const ultima = mensajes.findLast((m) => m.de === "hugo" && m.respondeA);
  const guardada = ultima?.respondeA && !vistas.has(ultima.respondeA) ? { respuesta: ultima, clave: ultima.respondeA } : null;
  // Lo que se escribe en vivo manda mientras su respuesta no se haya guardado.
  const enCurso = pendiente !== null && pendiente !== guardada?.clave && enVivo.cambios.length > 0;
  if (guardada && !enCurso) {
    // Una edición deshecha ya no está en la ficha: no se anima. Solo se animan
    // las reescrituras de texto, y no las de una lista a la que se le agregó o
    // quitó algo en la misma edición: sus posiciones ya no son las de ahora.
    const edicion = guardada.respuesta.deshecha ? [] : (guardada.respuesta.edicion ?? []);
    const movidas = new Set(edicion.flatMap((c) => (c.operacion ? [c.campo] : [])));
    const objetivos = edicion.flatMap((c): ObjetivoEdicion[] =>
      !c.operacion && !movidas.has(c.campo) && esCampoEditable(c.campo)
        ? [{ campo: c.campo, indice: c.indice, texto: c.despues, antes: c.antes }]
        : [],
    );
    return { clave: guardada.clave, objetivos, final: true, confirmada: true };
  }
  if (!pendiente || enVivo.cambios.length === 0) return null;
  const objetivos = enVivo.cambios.flatMap((c): ObjetivoEdicion[] =>
    esCampoEditable(c.campo) ? [{ campo: c.campo, indice: c.indice, texto: c.texto, antes: null }] : [],
  );
  return { clave: pendiente, objetivos, final: enVivo.listo, confirmada: false };
}
