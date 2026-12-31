import "server-only";
import mammoth from "mammoth";
import * as XLSX from "xlsx";

/**
 * Filas que se leen por hoja de Excel. Un presupuesto o un cronograma reales
 * caben de sobra. El límite evita recorrer hojas con formato hasta la fila un
 * millón.
 */
export const MAX_FILAS_HOJA = 5_000;

export const MIME_WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MIME_EXCEL = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const formatoNumero = (n: number) => n.toLocaleString("es-CO");

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** Quita etiquetas y decodifica las entidades que produce mammoth. */
function textoPlano(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, e: string) => ENTIDADES[e])
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Convierte el HTML de mammoth en texto con la estructura que el modelo
 * necesita: títulos con `#`, viñetas con `-` y cada fila de tabla en una línea
 * con sus celdas separadas por `|`.
 */
export function htmlATexto(html: string): string {
  return html
    .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/g, (_, fila: string) => {
      const celdas = [...fila.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => textoPlano(c[1]));
      return `| ${celdas.join(" | ")} |\n`;
    })
    .replace(/<table[^>]*>/g, "\n")
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/g, (_, n: string, t: string) => `\n\n${"#".repeat(Number(n))} ${textoPlano(t)}\n`)
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/g, (_, t: string) => `\n- ${textoPlano(t)}`)
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/(p|table|ul|ol)>/g, "\n")
    .split("\n")
    .map(textoPlano)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Texto de un Word (.docx), con títulos, listas y tablas. */
export async function textoDeWord(contenido: Uint8Array): Promise<string> {
  const { value } = await mammoth.convertToHtml(
    { buffer: Buffer.from(contenido) },
    // Las imágenes no aportan texto y mammoth las incrustaría en base64.
    { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
  );
  return htmlATexto(value);
}

/** Marca de una celda vacía con color de relleno. */
export const MARCA_RELLENO = "■";

/** Columnas que se leen por hoja: evita recorrer rangos con formato hasta la columna XFD. */
const MAX_COLUMNAS_HOJA = 200;

/** True si la celda tiene un relleno sólido que no es blanco. */
export function tieneRelleno(celda: XLSX.CellObject | undefined): boolean {
  const estilo = celda?.s as { patternType?: string; fgColor?: { rgb?: string } } | undefined;
  return estilo?.patternType === "solid" && estilo.fgColor?.rgb?.toUpperCase() !== "FFFFFF";
}

/** Celdas tapadas por una combinación (todas menos la de arriba a la izquierda). */
function celdasCombinadas(hoja: XLSX.WorkSheet): Set<string> {
  const tapadas = new Set<string>();
  for (const m of hoja["!merges"] ?? []) {
    for (let r = m.s.r; r <= m.e.r; r++) {
      for (let c = m.s.c; c <= m.e.c; c++) {
        if (r !== m.s.r || c !== m.s.c) tapadas.add(XLSX.utils.encode_cell({ r, c }));
      }
    }
  }
  return tapadas;
}

/**
 * Encabezado de una columna de selección, como "Seleccionar con una X el
 * indicador a usar" en la hoja de indicadores de la MGA. Exige la X: un rótulo
 * de formulario como "Seleccione el municipio" no es un catálogo.
 */
const ENCABEZADO_SELECCION = /^seleccion(e|ar)\b.*\bX\b/i;

type LecturaHoja = {
  filas: string[];
  /** Filas de un catálogo con columna de selección que no se marcaron. */
  sinSeleccionar: number;
};

/**
 * Filas de una hoja con el texto que muestra cada celda, sin celdas vacías al
 * final. Una celda vacía con color se marca con `■` solo si su fila tiene
 * texto y también celdas vacías sin color, como la fila de una actividad en un
 * Gantt. Si no, el color es de un encabezado o una franja decorativa.
 *
 * Si la hoja es un catálogo con una columna "Seleccionar...", como los casi
 * 2.000 indicadores de gestión de la MGA, debajo de ese encabezado solo se
 * dejan las filas marcadas. Las demás son el catálogo del DNP y no dicen nada
 * del proyecto.
 */
function filasDeHoja(hoja: XLSX.WorkSheet): LecturaHoja {
  if (!hoja["!ref"]) return { filas: [], sinSeleccionar: 0 };
  const rango = XLSX.utils.decode_range(hoja["!ref"]);
  const ultimaColumna = Math.min(rango.e.c, rango.s.c + MAX_COLUMNAS_HOJA - 1);
  const tapadas = celdasCombinadas(hoja);
  const filas: string[] = [];
  let columnaSeleccion: number | null = null;
  let sinSeleccionar = 0;
  for (let r = rango.s.r; r <= rango.e.r; r++) {
    const celdas: Array<{ texto: string; relleno: boolean }> = [];
    for (let c = rango.s.c; c <= ultimaColumna; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      const celda = hoja[ref] as XLSX.CellObject | undefined;
      if (tapadas.has(ref)) {
        celdas.push({ texto: "", relleno: false });
        continue;
      }
      const texto = celda && celda.t !== "z" ? XLSX.utils.format_cell(celda).replace(/\s+/g, " ").trim() : "";
      celdas.push({ texto, relleno: !texto && tieneRelleno(celda) });
    }
    if (columnaSeleccion !== null && celdas.some((c) => c.texto) && !celdas[columnaSeleccion]?.texto) {
      sinSeleccionar++;
      continue;
    }
    if (columnaSeleccion === null) {
      const i = celdas.findIndex((c) => ENCABEZADO_SELECCION.test(c.texto));
      if (i >= 0) columnaSeleccion = i;
    }

    const vacias = celdas.filter((c) => !c.texto);
    const esGantt =
      celdas.some((c) => c.texto) && vacias.some((c) => c.relleno) && vacias.some((c) => !c.relleno);
    const textos = celdas.map((c) => c.texto || (esGantt && c.relleno ? MARCA_RELLENO : ""));
    while (textos.length > 0 && textos.at(-1) === "") textos.pop();
    if (textos.length > 0) filas.push(textos.join(" | "));
  }
  return { filas, sinSeleccionar };
}

/**
 * Texto de un Excel (.xlsx): cada hoja con su nombre y sus filas, con las
 * celdas separadas por `|`. Usa el valor que muestra la hoja (fechas, montos
 * con formato, resultado de las fórmulas). Las celdas vacías con color se
 * marcan con `■`: en un cronograma son las semanas de cada actividad.
 */
export function textoDeExcel(contenido: Uint8Array): string {
  const libro = XLSX.read(contenido, { type: "array", sheetRows: MAX_FILAS_HOJA, cellStyles: true });
  const hojas = libro.SheetNames.map((nombre) => {
    const hoja = libro.Sheets[nombre];
    const { filas, sinSeleccionar } = filasDeHoja(hoja);
    if (filas.length === 0) return `## Hoja: ${nombre}\n[Hoja vacía]`;

    const nota = filas.some((f) => f.includes(MARCA_RELLENO))
      ? `\n[${MARCA_RELLENO} = celda vacía con color de relleno. En un cronograma marca las semanas o meses de la actividad. En otros formatos puede ser solo diseño de la hoja.]`
      : "";
    // Con `sheetRows`, `!fullref` guarda el rango real si la hoja era más larga.
    const completo = hoja["!fullref"] && XLSX.utils.decode_range(hoja["!fullref"]).e.r + 1;
    const aviso =
      completo && completo > MAX_FILAS_HOJA
        ? `\n[Hoja recortada: se leyeron las primeras ${formatoNumero(MAX_FILAS_HOJA)} de ${formatoNumero(completo)} filas. No supongas el contenido del resto.]`
        : "";
    const catalogo = sinSeleccionar
      ? `\n[Se omitieron ${formatoNumero(sinSeleccionar)} filas del catálogo sin marcar en la columna de selección. ` +
        `Las filas listadas debajo del encabezado son las únicas seleccionadas.]`
      : "";
    return `## Hoja: ${nombre}${nota}\n${filas.join("\n")}${catalogo}${aviso}`;
  });
  return hojas.join("\n\n");
}
