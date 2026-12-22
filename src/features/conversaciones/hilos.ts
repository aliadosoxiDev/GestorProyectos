/** Nombre del hilo que tiene todo proyecto: donde se ideó la primera vez. En pantalla, los hilos se llaman chats. */
export const TITULO_HILO_PRINCIPAL = "Chat principal";

/**
 * El título que se muestra. El del principal sale de aquí y no de la base:
 * los que se crearon antes guardan "Hilo principal".
 */
export function tituloVisible(hilo: { titulo: string; principal: boolean }): string {
  return hilo.principal ? TITULO_HILO_PRINCIPAL : hilo.titulo;
}

/** Lo que queda en el hilo cuando el equipo detiene una respuesta de Hugo. */
export const RESPUESTA_DETENIDA = "Respuesta detenida. Hugo no terminó de contestar este mensaje ni guardó lo que alcanzó a hacer.";

const MAX_TITULO = 60;

/** El título de un hilo nuevo: su primer mensaje en una línea, recortado. */
export function tituloDeHilo(texto: string): string {
  const linea = texto.replace(/\s+/g, " ").trim();
  if (!linea) return "Chat nuevo";
  return linea.length > MAX_TITULO ? `${linea.slice(0, MAX_TITULO - 1).trimEnd()}…` : linea;
}
