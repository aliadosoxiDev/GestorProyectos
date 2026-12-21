/**
 * Texto de la BD dentro de un documento LaTeX de formulación.
 *
 * Todo lo que llega de usuarios o de datos del proyecto (nombre, entidad,
 * correo, celdas de tablas) pasa por aquí antes de ir a un argumento de la
 * clase `hugo` (`\proyecto{...}`, filas de `tablahugo`, ramas de los árboles).
 * Sin esto, un `&`, `%`, `_` o `#` en el texto rompe la compilación.
 */

const REEMPLAZOS: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "{": "\\{",
  "}": "\\}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
  // Fuera de \verb los corchetes son texto, pero al inicio de un argumento
  // (p. ej. después de \item o de una rama de forest) abren uno opcional.
  "[": "{[}",
  "]": "{]}",
};

const ESPECIALES = /[\\{}&%$#_~^[\]]/g;

// Caracteres de control (salvo espacios) que XeLaTeX no imprime o rechaza.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Escapa un texto para usarlo en línea dentro de LaTeX. Junta los espacios y
 * saltos de línea en uno solo: una línea en blanco cortaría el párrafo, y en
 * una celda de tabla o en un nodo del árbol eso no compila.
 */
export function escaparLatex(texto: string): string {
  return texto
    .replace(CONTROL, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(ESPECIALES, (c) => REEMPLAZOS[c]!)
    .replace(/-{2,}/g, (m) => m.split("").join("{}"));
}

/**
 * Escapa un texto de varios párrafos (separados por líneas en blanco) para el
 * cuerpo de una sección, conservando la división entre párrafos sin dejar
 * líneas vacías sueltas ni caracteres de control.
 */
export function escaparLatexParrafos(texto: string): string {
  return texto
    .replace(CONTROL, "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((parrafo) => escaparLatex(parrafo))
    .filter((parrafo) => parrafo.length > 0)
    .join("\n\n");
}
