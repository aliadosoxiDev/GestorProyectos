/** Letras con tilde y su reemplazo, una a una, para `translate` de Postgres y para el texto en memoria. */
export const CON_TILDE = "áéíóúüñ";
export const SIN_TILDE = "aeiouun";

/** Minúsculas sin tildes, con el mismo largo del texto: las posiciones siguen sirviendo. */
export const textoPlano = (texto: string) => texto.toLowerCase().replace(/[áéíóúüñ]/g, (l) => SIN_TILDE[CON_TILDE.indexOf(l)]);

const VACIAS = new Set(
  "las los del que por para desde con sin una uno unas unos sobre como cual cuales fue era son mas entre cuanto cuanta cuantos cuantas donde cuando nos les sus este esta ese esa eso dio".split(" "),
);

/** "aulas" y "aula", "portátiles" y "portátil": se busca por el comienzo de la palabra. */
function singular(palabra: string) {
  if (/\d/.test(palabra) || palabra.length < 5) return palabra;
  if (/[^aeiou]es$/.test(palabra) && palabra.length > 5) return palabra.slice(0, -2);
  return palabra.endsWith("s") ? palabra.slice(0, -1) : palabra;
}

/**
 * Las palabras que cuentan de una consulta, sin tildes ni plural. Las cifras
 * van enteras ("340.626.752") y las de una o dos no cuentan: están en todas partes.
 */
export function palabrasBusqueda(consulta: string): string[] {
  const palabras = textoPlano(consulta.normalize("NFC")).match(/[a-z0-9]+(?:[.,]\d+)*/g) ?? [];
  return [...new Set(palabras.filter((p) => p.length >= 3 && !VACIAS.has(p)).map(singular))];
}

/** Cuántas palabras debe traer un mensaje: más de la mitad, y las dos si son dos. */
export const minimoPalabras = (total: number) => Math.floor(total / 2) + 1;

/** Expresión que encuentra la palabra solo al comienzo de otra: "via" no está en "todavía". */
export const comienzoPalabra = (palabra: string) => palabra.replace(/[.,]/g, "[.,]");
