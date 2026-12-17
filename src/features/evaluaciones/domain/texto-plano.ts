/** Texto del agente sin marcas de Markdown, para vistas previas recortadas y para copiar. */
export function textoPlano(texto: string): string {
  return texto
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/(^|[^*])\*(?!\s)([^*\n]+?)\*/g, "$1$2")
    .replace(/^#{1,6}\s+/gm, "");
}
