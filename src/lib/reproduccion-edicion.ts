/**
 * Motor puro para animar cómo Hugo edita o diligencia una ficha: su orbe viaja
 * hasta cada campo, selecciona el texto anterior si lo había y escribe el nuevo
 * a un ritmo legible, llegue de golpe o por partes.
 */

/** Lo que Hugo quiere dejar en un campo. `antes` puede llegar precalculado. */
export type ObjetivoEdicion<K extends string = string> = {
  campo: K;
  indice: number | null;
  texto: string;
  antes: string | null;
};

/** De dónde sale la edición: en vivo mientras Hugo trabaja o confirmada al terminar. */
export type FuenteEdicion<K extends string = string> = {
  /** Identificador de esta edición o tanda de cambios. */
  clave: string;
  objetivos: ObjetivoEdicion<K>[];
  /** Hugo terminó de enviar los cambios. */
  final: boolean;
  /** Los cambios quedaron confirmados en el estado final. */
  confirmada: boolean;
};

type Paso<K extends string = string> = {
  campo: K;
  indice: number | null;
  antes: string;
  objetivo: string;
  /** Letras ya escritas, con fracción para avanzar parejo entre cuadros. */
  avance: number;
  hecho: boolean;
};

export type Fase = "volando" | "seleccion" | "escribiendo" | "pausa" | "espera" | "cierre";

export type Maquina<K extends string = string> = {
  clave: string;
  pasos: Paso<K>[];
  fase: Fase;
  /** Cuándo empezó la fase (ms, del reloj del cuadro). */
  desde: number;
  /** Cuadro anterior, para medir cuánto escribir. */
  ultimo: number;
  final: boolean;
  confirmada: boolean;
};

export type TiemposReproduccion = {
  volando: number;
  seleccion: number;
  pausa: number;
  cierre: number;
  espera: number;
};

/** Duraciones por defecto en milisegundos. */
export const TIEMPOS: TiemposReproduccion = {
  /** El orbe viaja hasta el campo. */
  volando: 850,
  /** El texto anterior se ve seleccionado antes de reemplazarlo. */
  seleccion: 500,
  /** Respiro entre un campo y el siguiente. */
  pausa: 450,
  /** El resaltado se apaga y el orbe se va. */
  cierre: 1600,
  /** Si la confirmación final no llega, la edición se suelta. */
  espera: 12_000,
};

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

const actual = <K extends string>(m: Maquina<K>) => m.pasos.findIndex((p) => !p.hecho);

/**
 * Lleva a la máquina lo que trae la fuente. Una edición nueva empieza desde
 * el orbe volando. La misma edición actualiza los textos sin perder lo ya
 * escrito. Una confirmación sin cambios suelta la edición (null).
 */
export function sincronizar<K extends string>(
  maquina: Maquina<K> | null,
  fuente: FuenteEdicion<K>,
  leerAntes: (campo: K, indice: number | null) => string,
  ahora: number,
  instantaneo = false,
): Maquina<K> | null {
  if (fuente.objetivos.length === 0) return fuente.confirmada || !maquina || maquina.clave !== fuente.clave ? null : maquina;

  const previa = maquina?.clave === fuente.clave ? maquina : null;
  const enCurso = previa ? previa.pasos[actual(previa)] : undefined;
  const pasos = fuente.objetivos.map((o): Paso<K> => {
    const existente = previa?.pasos.find((p) => mismaPosicion(p, o));
    if (existente) {
      const avance = Math.min(existente.avance, prefijoComun(existente.objetivo, o.texto));
      return { ...existente, objetivo: o.texto, avance, hecho: existente.hecho && avance >= o.texto.length };
    }
    const antes = o.antes ?? leerAntes(o.campo, o.indice);
    return { campo: o.campo, indice: o.indice, antes, objetivo: o.texto, avance: instantaneo ? o.texto.length : 0, hecho: instantaneo };
  });

  const base = { clave: fuente.clave, pasos, final: fuente.final, confirmada: fuente.confirmada };
  if (!previa) return { ...base, fase: instantaneo ? "pausa" : "volando", desde: ahora, ultimo: ahora };

  // Si cambió el campo que tocaba escribir, el orbe va al nuevo.
  const siguiente = pasos.find((p) => !p.hecho);
  const cambioDeCampo = enCurso && siguiente && !mismaPosicion(enCurso, siguiente);
  const reabierta = previa.fase === "cierre" && siguiente;
  if (cambioDeCampo || reabierta) return { ...previa, ...base, fase: "volando", desde: ahora };
  return { ...previa, ...base };
}

/** Avanza la máquina al cuadro `ahora`. Null cuando la edición terminó. */
export function avanzar<K extends string>(
  m: Maquina<K>,
  ahora: number,
  tiempos: TiemposReproduccion = TIEMPOS,
): Maquina<K> | null {
  const dt = Math.max(0, ahora - m.ultimo);
  const pasado = ahora - m.desde;
  const con = (cambios: Partial<Maquina<K>>): Maquina<K> => ({ ...m, ultimo: ahora, ...cambios });
  const i = actual(m);

  if (i === -1) {
    if (m.final && m.confirmada) {
      if (m.fase !== "cierre") return con({ fase: "cierre", desde: ahora });
      return pasado >= tiempos.cierre ? null : con({});
    }
    if (m.fase !== "espera") return con({ fase: "espera", desde: ahora });
    return pasado >= tiempos.espera ? null : con({});
  }

  const paso = m.pasos[i];
  switch (m.fase) {
    case "espera":
    case "cierre":
      return con({ fase: "volando", desde: ahora });
    case "volando":
      if (pasado < tiempos.volando) return con({});
      return con({ fase: paso.antes ? "seleccion" : "escribiendo", desde: ahora });
    case "seleccion":
      return pasado < tiempos.seleccion ? con({}) : con({ fase: "escribiendo", desde: ahora });
    case "pausa":
      return pasado < tiempos.pausa ? con({}) : con({ fase: "volando", desde: ahora });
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

export type VistaEdicion<K extends string = string> = {
  /** El campo donde está el orbe. Null si espera o cierra. */
  activo: { campo: K; indice: number | null } | null;
  cierre: boolean;
  campos: { campo: K; indice: number | null; texto: string; estado: EstadoCampo }[];
};

export function vistaDe<K extends string>(m: Maquina<K>): VistaEdicion<K> {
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
