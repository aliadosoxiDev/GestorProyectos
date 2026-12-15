import "server-only";

/** Corta el HTML al último cierre de párrafo antes del límite; el navegador cierra lo que quede abierto. */
export function recortarHtml(html: string, limite: number): string {
  if (html.length <= limite) return html;
  const corte = html.lastIndexOf("</p>", limite);
  return corte > 0 ? html.slice(0, corte + 4) : html.slice(0, limite);
}
