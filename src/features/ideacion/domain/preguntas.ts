import type { PreguntaIdea, RespuestaIdea } from "@/db/schema";

/** Máximos que el código impone a lo que pregunta Hugo: el esquema no los fija para no depender del proveedor. */
export const MAX_PREGUNTAS = 3;
export const MAX_OPCIONES = 4;

/** Lo que queda registrado cuando el equipo no responde una pregunta. */
export const HUGO_DECIDE = "El equipo no respondió. Hugo decide con la evidencia y lo declara en la justificación.";

const IDS_OPCION = ["a", "b", "c", "d"] as const;

/** "Opción A:", "b)", "C." al inicio: la pantalla ya pone la letra. */
const PREFIJO_OPCION = /^\s*(?:opci[oó]n\s+)?[a-d]\s*[).:-]\s*/i;

/** Opciones comodín que repiten la "Otra respuesta" de la pantalla. */
const OPCION_COMODIN = /^(?:otr[ao]s?\b|ninguna\b|cualquier otr|ning[uú]n[ao]? de las anteriores)|que el equipo considere/i;

/** Instrucciones que el modelo a veces pega al final de la pregunta. */
const COLETILLA = /\s*(?:por favor\s*)?(?:elij[ae]|seleccione|escoja)\s+una\s+(?:opci[oó]n|respuesta)\s*[:.]?\s*$/i;

/**
 * Deja en la pregunta solo la pregunta: lo que el modelo escribió después del
 * primer signo de interrogación es contexto y pasa al porqué.
 */
function separarPregunta(pregunta: string, porQue: string): { pregunta: string; porQue: string } {
  const limpia = pregunta.trim().replace(COLETILLA, "").trim();
  const fin = limpia.indexOf("?");
  if (fin === -1) return { pregunta: limpia, porQue: porQue.trim() };
  const contexto = limpia.slice(fin + 1).trim();
  return { pregunta: limpia.slice(0, fin + 1), porQue: [contexto, porQue.trim()].filter(Boolean).join(" ") };
}

/**
 * Las preguntas como salen del modelo, limpias y con ids estables: hasta
 * `MAX_PREGUNTAS`, cada una con 2 a `MAX_OPCIONES` opciones. Sin letras ni
 * comodines en las opciones y sin contexto en la pregunta. Una pregunta con
 * menos de dos opciones no sirve para elegir y se descarta.
 */
export function normalizarPreguntas(salida: { pregunta: string; porQue: string; opciones: string[] }[]): PreguntaIdea[] {
  return salida
    .map((p) => ({
      ...separarPregunta(p.pregunta, p.porQue),
      opciones: [...new Set(p.opciones.map((o) => o.replace(PREFIJO_OPCION, "").trim()).filter((o) => o && !OPCION_COMODIN.test(o)))].slice(
        0,
        MAX_OPCIONES,
      ),
    }))
    .filter((p) => p.pregunta && p.opciones.length >= 2)
    .slice(0, MAX_PREGUNTAS)
    .map((p, i) => ({
      id: `p${i + 1}`,
      pregunta: p.pregunta,
      porQue: p.porQue,
      opciones: p.opciones.map((texto, j) => ({ id: IDS_OPCION[j], texto })),
    }));
}

/**
 * Lo que eligió el equipo, resuelto a texto para el ideador y el validador.
 * El texto de "otra" manda sobre la opción. Una pregunta sin respuesta válida
 * queda en manos de Hugo.
 */
export function resolverRespuestas(
  preguntas: PreguntaIdea[],
  entrada: { preguntaId: string; opcionId: string | null; otra: string | null }[],
): RespuestaIdea[] {
  return preguntas.map((p) => {
    const r = entrada.find((e) => e.preguntaId === p.id);
    const otra = r?.otra?.trim();
    const opcion = p.opciones.find((o) => o.id === r?.opcionId);
    return { pregunta: p.pregunta, respuesta: otra || opcion?.texto || HUGO_DECIDE };
  });
}

/** Cómo queda registrada la nota libre que el equipo escribió al responder. */
export const PREGUNTA_NOTA = "Indicaciones del equipo al responder";

/** Agrega a las respuestas la nota libre del equipo, si escribió algo. */
export function conNota(respuestas: RespuestaIdea[], nota: string | null | undefined): RespuestaIdea[] {
  const limpia = nota?.trim();
  return limpia ? [...respuestas, { pregunta: PREGUNTA_NOTA, respuesta: limpia }] : respuestas;
}

/** Las decisiones del equipo como las leen el ideador y el validador. Vacío si no hay. */
export function textoDecisiones(respuestas: RespuestaIdea[]): string {
  if (respuestas.length === 0) return "";
  const lineas = respuestas.map((r) => `- ${r.pregunta}\n  Respuesta: ${r.respuesta}`);
  return `=== DECISIONES DEL EQUIPO ANTE LAS PREGUNTAS DE HUGO ===\nSon parte de la ficha: respétalas.\n${lineas.join("\n")}`;
}
