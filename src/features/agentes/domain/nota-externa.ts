/** Con esto empieza una nota escrita fuera de la app, como las que se guardan desde Claude. */
export const INICIO_NOTA_EXTERNA = "**Nota escrita en Claude.**";

/**
 * Una nota externa va en el chat como mensaje de Hugo, pero él no la escribió ni
 * la comprobó: sus cifras y páginas no respaldan lo que conteste después.
 */
export const esNotaExterna = (m: { de: string; texto: string }) => m.de === "hugo" && m.texto.startsWith(INICIO_NOTA_EXTERNA);
