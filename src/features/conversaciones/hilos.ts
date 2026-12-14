/** Nombre del hilo que tiene todo proyecto: donde se ideó la primera vez. */
export const TITULO_HILO_PRINCIPAL = "Hilo principal";

/** Lo que queda en el hilo cuando el equipo detiene una respuesta de Hugo. */
export const RESPUESTA_DETENIDA = "Respuesta detenida. Hugo no terminó de contestar este mensaje ni guardó lo que alcanzó a hacer.";

const MAX_TITULO = 60;

/** El título de un hilo nuevo: su primer mensaje en una línea, recortado. */
export function tituloDeHilo(texto: string): string {
  const linea = texto.replace(/\s+/g, " ").trim();
  if (!linea) return "Hilo nuevo";
  return linea.length > MAX_TITULO ? `${linea.slice(0, MAX_TITULO - 1).trimEnd()}…` : linea;
}
