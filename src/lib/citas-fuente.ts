/**
 * Las citas que el perfil de la idea lleva en sus textos: el número de la
 * fuente entre corchetes y, si acaso, el lugar dentro de ella. «[1]», «[1, 2]»,
 * «[1, p. 74, Tabla 71]», «[1, pp. 14, 88-89]» y «[1, p. 83; 2]». Se leen en un
 * solo sitio: con un patrón en cada uno, las citas con página se quedaron sin
 * cotejar y llegaron con corchetes al modelo MGA.
 */

/** Con qué empieza el lugar. Sin una de estas palabras, «[12, Risaralda]» no es una cita. */
const LUGAR =
  /(?:p{1,2}\.|p[áa]g(?:ina)?s?\b|tablas?\b|cuadros?\b|gr[áa]fic[ao]s?\b|fig(?:ura)?s?\b|anexos?\b|num(?:eral(?:es)?)?\b|art(?:[íi]culos?)?\b|hojas?\b|pestañas?\b|filas?\b|folios?\b|cap(?:[íi]tulos?)?\b|secci[óo]n(?:es)?\b)[^[\];]*/
    .source;
const NUMEROS = /\d{1,2}(?!\d)(?:\s*,\s*\d{1,2}(?!\d))*/.source;
const SEPARADOR = /\s*;\s*/.source;
const GRUPO = `${NUMEROS}(?:\\s*[,:]?\\s*${LUGAR})?`;
const CORCHETE = `\\[\\s*${GRUPO}(?:${SEPARADOR}${GRUPO})*\\s*\\]`;

/** Una cita. Con la bandera `g`: úsala con `matchAll` o `replace`. */
export const CITA = new RegExp(CORCHETE, "gi");
/** Una cita o varias pegadas: «[2, 4]» y «[2][4]» respaldan juntas la misma cláusula. */
export const CITAS_PEGADAS = new RegExp(`${CORCHETE}(?:\\s*${CORCHETE})*`, "gi");
const CITA_CON_ESPACIO = new RegExp(`\\s*${CORCHETE}`, "gi");
const NUMEROS_AL_INICIO = new RegExp(`^\\s*(${NUMEROS})\\s*[,:]?\\s*`);

/** Una fuente citada, por su posición desde 1, y dónde está el dato en ella («p. 74, Tabla 71»). */
export type ParteCita = { fuente: number; lugar: string | null };

/** Las fuentes de una cita o de varias pegadas, en orden. El lugar es de la fuente que lo tiene al lado. */
export function partesDeCita(cita: string): ParteCita[] {
  return cita.split(/[[\];]/).flatMap((grupo) => {
    const inicio = NUMEROS_AL_INICIO.exec(grupo);
    if (!inicio) return [];
    const lugar = grupo.slice(inicio[0].length).trim() || null;
    const fuentes = inicio[1].split(",").map(Number);
    return fuentes.map((fuente, i) => ({ fuente, lugar: i === fuentes.length - 1 ? lugar : null }));
  });
}

/** La cita escrita. Después de un lugar, la siguiente va en su propio corchete: «[1, 2]», «[1, p. 83][2]». */
export function escribirCita(partes: readonly ParteCita[]): string {
  const texto = partes
    .map(({ fuente, lugar }, i) => `${i === 0 ? "" : partes[i - 1].lugar ? "][" : ", "}${fuente}${lugar ? `, ${lugar}` : ""}`)
    .join("");
  return `[${texto}]`;
}

/** El texto sin citas ni el espacio que las separa del dato. */
export const borrarCitas = (texto: string) => texto.replace(CITA_CON_ESPACIO, "");
