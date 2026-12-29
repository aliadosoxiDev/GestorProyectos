/**
 * Español sin tildes ni eñes («disenios», «areas», «comparacion»). DeepSeek
 * escribe a veces así todo lo que va en una llamada a una herramienta, aunque
 * en el mismo turno le conteste bien al equipo
 * (docs/incidentes/2026-12-documentos-sin-tildes.md). Aquí se reconoce y se
 * comprueba la corrección. Quien corrige es otro modelo
 * (`lib/ai/restituir-tildes.ts`), porque «esta» o «publico» dependen de la frase.
 */

/** Palabras que en español siempre llevan tilde o eñe, como salen sin ella. Las que tienen dos formas válidas (mas, esta, publico, tramite, secretaria) no van. */
const SIN_DUDA: Readonly<Record<string, string>> = {
  area: "área", areas: "áreas", item: "ítem", items: "ítems",
  disenio: "diseño", disenios: "diseños", diseno: "diseño", disenos: "diseños",
  anio: "año", anios: "años", danio: "daño", danios: "daños", banio: "baño", banios: "baños", banos: "baños",
  senal: "señal", senales: "señales", senalizacion: "señalización", espanol: "español", pequeno: "pequeño", pequena: "pequeña", ninos: "niños", ninas: "niñas",
  codigo: "código", codigos: "códigos", numeros: "números", pagina: "página", paginas: "páginas", titulos: "títulos", capitulos: "capítulos",
  tecnico: "técnico", tecnica: "técnica", tecnicos: "técnicos", tecnicas: "técnicas",
  fisico: "físico", fisica: "física", fisicos: "físicos", fisicas: "físicas",
  economico: "económico", economica: "económica", economicos: "económicos", economicas: "económicas",
  electrico: "eléctrico", electrica: "eléctrica", electricos: "eléctricos", electricas: "eléctricas",
  sismico: "sísmico", sismica: "sísmica", hidraulico: "hidráulico", hidraulica: "hidráulica", mecanica: "mecánica",
  basico: "básico", basica: "básica", maximo: "máximo", maxima: "máxima", minimo: "mínimo", minima: "mínima",
  metodologia: "metodología", tecnologia: "tecnología", tecnologias: "tecnologías", tecnologica: "tecnológica", ingenieria: "ingeniería", interventoria: "interventoría",
  garantia: "garantía", garantias: "garantías", categoria: "categoría", energia: "energía", alcaldia: "alcaldía", mayoria: "mayoría",
  tambien: "también", segun: "según", ademas: "además", despues: "después", traves: "través", asi: "así", estan: "están", seran: "serán", debera: "deberá", deberan: "deberán", podra: "podrá", podran: "podrán", ningun: "ningún",
  region: "región", gestion: "gestión", reunion: "reunión", poblacion: "población", vehiculo: "vehículo", vehiculos: "vehículos", linea: "línea", lineas: "líneas", dias: "días",
};
/** Toda palabra terminada en -ción, -sión o -xión lleva tilde. */
const TERMINA_EN_ION = /^\p{L}*[cs]ion$|^\p{L}+xion$/u;

const PALABRA = /[\p{L}\p{M}]+/gu;
const CON_MARCA = /[áéíóúüñ]/iu;

/** Una palabra dentro de un archivo, una dirección, un código o un comando no es texto corrido. */
const esParteDeCodigo = (texto: string, desde: number, hasta: number) =>
  /[\p{N}_/\\@.-]/u.test(texto[desde - 1] ?? " ") || /^(?:[\p{N}_/\\@]|[.-][\p{L}\p{N}])/u.test(texto.slice(hasta, hasta + 2));

/** La palabra bien escrita si solo hay una forma posible, o null. Las que van todas en mayúsculas no: suelen venir así de la fuente. */
function correccionSegura(palabra: string): string | null {
  const minuscula = palabra.toLowerCase();
  if (palabra !== minuscula && palabra !== palabra[0] + minuscula.slice(1)) return null;
  const bien = Object.hasOwn(SIN_DUDA, minuscula) ? SIN_DUDA[minuscula] : TERMINA_EN_ION.test(minuscula) ? minuscula.replace(/ion$/, "ión") : null;
  if (!bien) return null;
  return palabra === minuscula ? bien : bien[0].toUpperCase() + bien.slice(1);
}

/** Las palabras de un texto a las que sin duda les falta la tilde o la eñe. */
export function palabrasSinTilde(texto: string): string[] {
  return [...texto.matchAll(PALABRA)]
    .filter((m) => !esParteDeCodigo(texto, m.index, m.index + m[0].length) && correccionSegura(m[0]))
    .map((m) => m[0]);
}

/** Con tantas palabras malas, el modelo escribió todo sin tildes y no fue un descuido. */
export const MUCHAS_SIN_TILDE = 3;

/**
 * Los textos que hay que corregir: los que traen una palabra mala y, si son
 * muchas en el conjunto, también los que no tienen ninguna tilde («esta mas
 * alto» no trae ninguna segura).
 */
export function textosPorCorregir(textos: readonly string[]): string[] {
  const unicos = [...new Set(textos)];
  const malas = new Map(unicos.map((t) => [t, palabrasSinTilde(t).length]));
  const todoMal = [...malas.values()].reduce((a, b) => a + b, 0) >= MUCHAS_SIN_TILDE;
  return unicos.filter((t) => malas.get(t)! > 0 || (todoMal && !CON_MARCA.test(t) && /\p{Ll}{2,}/u.test(t)));
}

const sinMarcas = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "");

/** Si `nueva` es la misma palabra con sus tildes y eñes. La eñe pudo salir como n, ni, nn o ny. Nunca quita una tilde que ya estaba. */
export function mismaPalabra(original: string, nueva: string): boolean {
  if (CON_MARCA.test(original)) return original === nueva;
  const patron = [...nueva.normalize("NFC")].map((l) => (l === "ñ" ? "n[iny]?" : l === "Ñ" ? "N[INYiny]?" : sinMarcas(l))).join("");
  return /^[\p{L}?[\]]+$/u.test(patron) && new RegExp(`^${patron}$`, "u").test(original);
}

/**
 * Lo que se acepta de una corrección: solo tildes y eñes, palabra por palabra.
 * Los signos, las cifras y los espacios son siempre los del original, así que
 * el corrector no puede cambiar un dato. Null si no conservó las palabras.
 */
export function aplicarCorreccion(original: string, corregido: string): string | null {
  const nuevas = corregido.normalize("NFC").match(PALABRA) ?? [];
  if (nuevas.length !== (original.match(PALABRA) ?? []).length) return null;
  let i = 0;
  return original.replace(PALABRA, (palabra: string, desde: number) => {
    const nueva = nuevas[i++];
    return !esParteDeCodigo(original, desde, desde + palabra.length) && mismaPalabra(palabra, nueva) ? nueva : palabra;
  });
}

/** Corrige sin modelo las palabras que tienen una sola forma posible. */
export const tildesSeguras = (texto: string) =>
  texto.replace(PALABRA, (palabra: string, desde: number) =>
    esParteDeCodigo(texto, desde, desde + palabra.length) ? palabra : (correccionSegura(palabra) ?? palabra));

/** Recorre los textos de un objeto y devuelve uno igual con lo que diga `fn`. No entra en los campos de `omitir`. */
export function conTextos<T>(valor: T, fn: (texto: string) => string, omitir: ReadonlySet<string> = new Set()): T {
  const recorrer = (v: unknown): unknown => {
    if (typeof v === "string") return fn(v);
    if (Array.isArray(v)) return v.map(recorrer);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, omitir.has(k) ? x : recorrer(x)]));
    return v;
  };
  return recorrer(valor) as T;
}
