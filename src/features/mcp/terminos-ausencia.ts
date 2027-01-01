/**
 * Qué busca el servidor cuando Claude dice que algo no está en el expediente.
 * Las palabras salen de la pregunta, no de Claude: con «adjunta licencia» una
 * licencia que sí estaba pasaba por ausente, porque ningún pasaje decía
 * «adjunta».
 */

export const sinTildes = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const palabrasDe = (texto: string) => sinTildes(texto).match(/[\p{L}\d]+/gu) ?? [];

/** Artículos, preposiciones, verbos con que se pregunta y palabras que están en todo expediente: no dicen qué falta. */
const VACIAS = new RegExp(
  "^(?:" +
    "los?|las?|el|del?|al|un[oa]?|unos|unas|que|por|para|con|sin|como|cual(?:es)?|donde|cuando|este|esta|estos|estas|esa|ese|sus?|son|sea|sean|ser|hay|haya|si|solo|segun|sobre|ante|entre|desde|hasta|tambien|otr[oa]s?|cada|tod[oa]s?|algun[oa]?s?|ningun[oa]?|mismo|misma|propi[oa]s?|mas|menos|muy|fue|han|sido|esta[n]?|se|no|ya|su" +
    "|(?:adjunt|anex|aport|acredit|cumpl|evidenci|demuestr|muestr|soport|describ|analiz|defin|establec|mencion|requier|requisit|correspond|respectiv|suscrit|expedid)\\p{L}*" +
    "|present(?:a|an|ar|ado|ada|ados|adas|e|en)|inclu(?:ye|yen|ir|ido|ida|idos|idas|ya|yan)|tra(?:e|en|er|iga)|contien(?:e|en)|conten(?:er|ido|ida)|exist(?:e|en|ir)|cuenta[n]?|tien(?:e|en)|tener|identifica[n]?|dic(?:e|en)|decir|indica[n]?|debe[n]?|deber|entrega[n]?|registra[n]?|necesita[n]?|interven(?:ir|ga|gan)|intervien(?:e|en)|divid(?:e|en|ir)|concuerda[n]?|esten|beneficiar|beneficia[n]?" +
    "|expedientes?|documentos?|documentacion|proyectos?|archivos?|informacion|entidad(?:es)?|actual(?:es)?|vigentes?|firmad[oa]s?|tecnic[oa]s?|competentes?|nacional(?:es)?|general(?:es)?|especific[oa]s?|debidamente|relacionad[oa]s?" +
    ")$",
  "u",
);

/** Clases de papel y palabras comunes: distinguen solo junto a otra. «Certificado de tradición» sí, «certificado» no. */
const COMUNES =
  /^(?:certificad|certificacion|constancia|carta|copia|acta|oficio|formato|informe|plan(?:es)?$|estudio|analisis|componente|producto|actividad|valor|obra|gestion|criterio|unidad|cantidad|fecha|entrega|responsable|funcional|programa|caracteristica|elemento|sede|municipio|secretaria|ministerio|construccion|servicio|sistema|equipo|educativ|territorial)/u;

/** Quién expide el papel: su nombre sale en todo el expediente y no dice si el papel está. */
const QUIEN_EXPIDE = /(?<!\p{L})(?:secretar[ií]a|ministerio|alcald[ií]a|gobernaci[oó]n)\s+(?:del?\s+)?(?:la\s+)?\p{L}+/giu;

/** La palabra sin plural. */
export const raizDe = (palabra: string) => palabra.replace(/(?:es|s)$/, "");

export type Termino = { palabras: string[]; texto: string };

/** Con más pares, los últimos son detalles de la pregunta. */
const MAX_TERMINOS = 14;

/**
 * Las parejas de palabras seguidas que distinguen lo que se pregunta y, si
 * solo una distingue, esa sola. Vacío si ninguna dice qué buscar: entonces no
 * se puede comprobar una ausencia.
 */
export function terminosDeAusencia(pregunta: string): Termino[] {
  const utiles = palabrasDe(pregunta.replace(QUIEN_EXPIDE, " ")).filter((p) => p.length >= 3 && !/^\d+$/.test(p) && !VACIAS.test(p));
  const lista = utiles.filter((p, i) => i === 0 || raizDe(utiles[i - 1]) !== raizDe(p));
  const distingue = (p: string) => !COMUNES.test(p);
  const pares = lista.slice(1).map((p, i) => [lista[i], p]).filter((par) => par.some(distingue));
  const solas = [...new Set(lista.filter(distingue))];
  const todos = [...pares, ...(solas.length === 1 ? [solas] : [])].map((palabras) => ({ palabras, texto: palabras.join(" ") }));
  return todos.filter((t, i) => todos.findIndex((x) => x.texto === t.texto) === i).slice(0, MAX_TERMINOS);
}

/** Cuántas palabras puede haber entre las dos para que hablen de lo mismo. */
const CERCA = 8;

/** Dónde un texto reúne las palabras, cerca una de otra: la posición de la primera, o -1. */
export function dondeReune(texto: string, palabras: readonly string[], cerca = CERCA, sinonimas: (a: string, b: string) => boolean = () => false): number {
  const tokens = [...texto.matchAll(/[\p{L}\p{M}\d]+/gu)].map((m) => ({ palabra: sinTildes(m[0]), en: m.index }));
  // Una palabra corta se compara entera: «río» no es «riohacha».
  const es = (palabra: string, buscada: string) => {
    const raiz = raizDe(sinTildes(buscada));
    return (raiz.length < 5 ? raizDe(palabra) === raiz : palabra.startsWith(raiz)) || sinonimas(palabra, buscada);
  };
  for (const [i, t] of tokens.entries()) {
    if (!palabras.some((p) => es(t.palabra, p))) continue;
    const ventana = tokens.slice(i, i + cerca + 1);
    if (palabras.every((p) => ventana.some((v) => es(v.palabra, p)))) return t.en;
  }
  return -1;
}
