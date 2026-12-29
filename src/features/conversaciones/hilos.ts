import type { FaseHilo } from "@/db/schema";

/** Nombre del hilo que tiene todo proyecto: donde se ideó la primera vez. En pantalla, los hilos se llaman chats. */
export const TITULO_HILO_PRINCIPAL = "Chat principal";

/**
 * El título que se muestra. El del principal sale de aquí y no de la base:
 * los que se crearon antes guardan "Hilo principal".
 */
export function tituloVisible(hilo: { titulo: string; principal: boolean }): string {
  return hilo.principal ? TITULO_HILO_PRINCIPAL : hilo.titulo;
}

/** Con esto empieza el título de los chats que se guardaron desde Claude. Hugo y el conector lo leen así. */
export const PREFIJO_CHAT_CLAUDE = "Claude: ";

/** El título para la pantalla, donde el logo de Claude reemplaza el prefijo. */
export function tituloConOrigen(hilo: { titulo: string; principal: boolean }): { titulo: string; deClaude: boolean } {
  const titulo = tituloVisible(hilo);
  const deClaude = !hilo.principal && titulo.startsWith(PREFIJO_CHAT_CLAUDE);
  return { titulo: deClaude ? titulo.slice(PREFIJO_CHAT_CLAUDE.length) : titulo, deClaude };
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

const ORDEN_ETAPAS: readonly FaseHilo[] = ["ideacion", "estructuracion", "formulacion"];

/**
 * El chat principal del proyecto, que sigue siendo el mismo al cambiar de
 * etapa: el que se abrió en Ideación, en un proyecto nuevo. Los de antes
 * pueden tener uno por etapa, y ahí sigue el de la más avanzada.
 */
export function principalDelProyecto<H extends { principal: boolean; fase: FaseHilo }>(hilos: readonly H[]): H | undefined {
  return hilos.filter((h) => h.principal).sort((a, b) => ORDEN_ETAPAS.indexOf(b.fase) - ORDEN_ETAPAS.indexOf(a.fase))[0];
}
