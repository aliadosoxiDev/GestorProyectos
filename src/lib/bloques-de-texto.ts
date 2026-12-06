/**
 * Divide el texto extraído en títulos, páginas, párrafos y filas.
 * Las hojas de cálculo separan las celdas con `|` y marcan con `■` las
 * celdas vacías con relleno. Los PDF usan marcas `[Página N]`.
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
