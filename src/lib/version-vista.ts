/**
 * Versión del dibujo de vistas previas y miniaturas de documentos. Súbela
 * cuando cambie cómo se renderiza un archivo (p. ej. `vista-docx.ts` o `vista-xlsx.ts`): las
 * miniaturas guardadas en Storage se regeneran y los visores piden la vista
 * nueva en lugar de la que el navegador tiene en caché.
 */
export const VERSION_VISTA_DOCUMENTOS = 5;

/**
 * Agrega `v=<clave>-<versión>` a la URL de una vista para invalidar la caché
 * del navegador. `clave` distingue además la versión del propio documento.
 */
export function conVersionVista(url: string, clave?: string | number): string {
  const valor = clave === undefined ? `${VERSION_VISTA_DOCUMENTOS}` : `${clave}-${VERSION_VISTA_DOCUMENTOS}`;
  return `${url}${url.includes("?") ? "&" : "?"}v=${valor}`;
}
