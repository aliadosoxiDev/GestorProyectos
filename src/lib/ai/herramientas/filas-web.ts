import "server-only";

/** Solo interpreta celdas completas en notación colombiana y conserva su posición original. */
export function cantidadesDeTabla(texto: string) {
  const filas = [];
  for (const [i, linea] of texto.split("\n").entries()) {
    if (!linea.includes("|")) continue;
    const celdas = linea.trim().replace(/^\||\|$/g, "").split("|");
    const cantidades = celdas.flatMap((celda, j) => {
      const original = celda.trim();
      const numero = original.replace(/^\$\s*|\s*\$$/g, "");
      if (!/^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/.test(numero)) return [];
      const valor = Number(numero.replaceAll(".", "").replace(",", "."));
      if (!Number.isFinite(valor) || Math.abs(valor) > Number.MAX_SAFE_INTEGER) return [];
      return [{ columna: j + 1, original, valor }];
    });
    if (cantidades.length) filas.push({ fila: i + 1, cantidades });
  }
  return filas;
}
