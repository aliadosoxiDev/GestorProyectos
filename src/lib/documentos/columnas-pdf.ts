import "server-only";

type Trozo = { str: string; transform: number[]; width: number; height: number };

/** Adaptado de Licitarus. Agrupa por altura y distingue palabras de celdas por el espacio horizontal. */
export function lineasConColumnas(items: Trozo[]): string[] {
  const ordenados = items.filter((t) => t.str.trim()).sort((a, b) => b.transform[5] - a.transform[5]);
  const filas: Trozo[][] = [];
  for (const t of ordenados) {
    const fila = filas.at(-1);
    const tolerancia = Math.max(2, Math.min(t.height || 10, fila?.[0].height || 10) / 2);
    if (fila && Math.abs(fila[0].transform[5] - t.transform[5]) <= tolerancia) fila.push(t);
    else filas.push([t]);
  }
  const lineas = filas.map((fila) => {
    fila.sort((a, b) => a.transform[4] - b.transform[4]);
    let linea = "";
    for (const [i, t] of fila.entries()) {
      const anterior = fila[i - 1];
      const texto = t.str.replace(/\s+/g, " ");
      if (anterior) {
        const hueco = t.transform[4] - anterior.transform[4] - anterior.width;
        const letra = anterior.width / anterior.str.length || (anterior.height || 10) / 2;
        const cifras = /\d$/.test(linea.trimEnd()) && /^\d/.test(texto.trimStart());
        if (hueco > Math.max(letra * 1.6, 3) || (cifras && hueco > letra / 4)) {
          linea = linea.trimEnd() + " | " + texto.trimStart();
          continue;
        }
        if (hueco > letra / 4 && !linea.endsWith(" ") && !texto.startsWith(" ")) linea += " ";
      }
      linea += texto;
    }
    return linea.trim();
  });
  // Los párrafos justificados también dejan huecos amplios. Conserva los
  // separadores en filas numéricas y encabezados de la misma anchura.
  const columnas = lineas.map((linea) => linea.split(" | "));
  const numericas = columnas.map((celdas) => celdas.length > 1 &&
    celdas.some((c) => /^[-$+]?\s*\d[\d., ]*\s*[%$]?$/.test(c.trim())));
  return lineas.map((linea, i) => {
    const encabezado = numericas[i + 1] && columnas[i].length === columnas[i + 1].length;
    return numericas[i] || encabezado ? linea : linea.replaceAll(" | ", " ");
  });
}
