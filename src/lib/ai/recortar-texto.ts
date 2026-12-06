import "server-only";

/**
 * Máximo de caracteres que se envían de un documento de texto (TXT, JSON).
 * Unos 15K tokens: basta para que el modelo vea estructura y contenido sin que
 * un archivo de datos llene la ventana de contexto.
 */
export const MAX_CARACTERES_TEXTO = 50_000;

const formatoNumero = (n: number) => n.toLocaleString("es-CO");

/** Corta un texto largo en el último salto de línea antes del límite. */
export function recortarTexto(texto: string, max = MAX_CARACTERES_TEXTO): string {
  if (texto.length <= max) return texto;
  const salto = texto.lastIndexOf("\n", max);
  const corte = salto > max / 2 ? salto : max;
  const lineas = texto.split("\n").length;
  const lineasMostradas = texto.slice(0, corte).split("\n").length;
  return (
    `${texto.slice(0, corte)}\n` +
    `[Documento recortado: se muestran ${formatoNumero(lineasMostradas)} de ${formatoNumero(lineas)} líneas ` +
    `(${formatoNumero(corte)} de ${formatoNumero(texto.length)} caracteres). ` +
    `Evalúalo con esta muestra y no supongas el contenido del resto.]`
  );
}
