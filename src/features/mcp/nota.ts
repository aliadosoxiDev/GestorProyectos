import { INICIO_NOTA_EXTERNA } from "@/features/agentes/domain/nota-externa";
import { PREFIJO_CHAT_CLAUDE, tituloDeHilo } from "@/features/conversaciones/hilos";

/** Cabe un informe de varias páginas. Hugo la relee entera al seguir en ese chat. */
export const MAX_CONTENIDO_NOTA = 20_000;

/**
 * Los dos mensajes con que una nota de Claude entra al proyecto. El primero es
 * de la persona, que decidió guardarla. El contenido va en el segundo porque lo
 * escribió un modelo: en un mensaje del equipo, Hugo daría sus cifras por
 * confirmadas. Las imágenes se quitan: al abrir el chat, el navegador las
 * pediría a un sitio que nadie eligió.
 */
export function mensajesDeNota({ titulo, contenido }: { titulo: string; contenido: string }) {
  const sinImagenes = contenido.replace(/!\[([^\]]*)\]/g, "[$1]").replace(/<img\b[^>]*>/gi, "");
  return {
    chat: tituloDeHilo(`${PREFIJO_CHAT_CLAUDE}${titulo}`),
    equipo: `Guardé una nota desde Claude: ${titulo}`,
    hugo: `${INICIO_NOTA_EXTERNA} No la he comprobado. Antes de usar una cifra, hay que buscarla en el expediente.\n\n${sinImagenes}`,
  };
}
