/**
 * El texto extraído de un documento de la biblioteca, en bloques para el
 * visor de la pantalla de requisitos, y el enlace entre cada requisito y el
 * numeral de la lista de verificación de la ART de donde sale.
 *
 * Las listas vienen de hojas de cálculo: cada fila es una línea con las celdas
 * separadas por `|` y `■` en las celdas vacías con relleno. La normativa viene
 * de PDF: párrafos partidos en líneas y marcas `[Página N]`.
 */

export type Bloque =
  | { tipo: "titulo"; texto: string }
  | { tipo: "pagina"; texto: string }
  | { tipo: "parrafo"; texto: string }
  /** Una fila de hoja de cálculo. `numeral` si empieza por uno de la lista (`2a`). */
  | { tipo: "fila"; celdas: string[]; numeral: string | null };

const NOTA_RELLENO = /^\[■ = /;
const PAGINA = /^\[(Página \d+)\]$/;
const NUMERAL = /^(\d+)([a-z]?)\.\s/;

export function bloquesDeTexto(texto: string): Bloque[] {
  const bloques: Bloque[] = [];
  let parrafo: string[] = [];
  const cerrarParrafo = () => {
    if (parrafo.length > 0) bloques.push({ tipo: "parrafo", texto: parrafo.join("\n") });
    parrafo = [];
  };

  for (const crudo of texto.split("\n")) {
    const linea = crudo.trim();
    const pagina = PAGINA.exec(linea);
    if (!linea || NOTA_RELLENO.test(linea)) {
      cerrarParrafo();
    } else if (linea.startsWith("## ")) {
      cerrarParrafo();
      bloques.push({ tipo: "titulo", texto: linea.slice(3).replace(/^Hoja:\s*/, "") });
    } else if (pagina) {
      cerrarParrafo();
      bloques.push({ tipo: "pagina", texto: pagina[1] });
    } else if (linea.includes("|")) {
      cerrarParrafo();
      const celdas = linea
        .split("|")
        .map((c) => c.trim())
        .filter((c) => c && !/^[■\s]+$/.test(c));
      if (celdas.length === 0) continue;
      const m = NUMERAL.exec(celdas[0]);
      bloques.push({ tipo: "fila", celdas, numeral: m ? `${Number(m[1])}${m[2]}` : null });
    } else {
      parrafo.push(linea);
    }
  }
  cerrarParrafo();
  return bloques;
}

/**
 * El numeral de la lista de donde sale un requisito, por su código: `ORD-02A`
 * es el numeral 2a. Si la lista no tiene ese numeral con letra, la letra puede
 * ser un literal dentro del numeral (`OXIRP-10B` es el literal B del numeral
 * 10). Si tampoco, el requisito no figura en la lista: sale del Manual o del
 * Decreto.
 */
export function numeralDeRequisito(codigo: string, bloques: Bloque[]): string | null {
  const m = /-(\d+)([A-Z]?)$/.exec(codigo);
  if (!m) return null;
  const numero = String(Number(m[1]));
  const letra = m[2].toLowerCase();
  const filas = new Map<string, string>();
  for (const b of bloques) {
    if (b.tipo === "fila" && b.numeral && !filas.has(b.numeral)) filas.set(b.numeral, b.celdas[0]);
  }
  if (filas.has(numero + letra)) return numero + letra;
  const base = filas.get(numero);
  if (letra && base && new RegExp(`(^|[\\s(])${letra}\\)`, "i").test(base)) return numero;
  return null;
}
