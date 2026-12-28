/**
 * Forma de las rutas de los documentos que genera Hugo, compartida por la
 * validación del servidor y por la vista previa del cliente para que no se
 * desincronicen.
 */

/** `personal` o el id del proyecto. */
export const CARPETA_ARCHIVO_HUGO = String.raw`personal|[0-9a-f-]{36}`;

/** `<uuid>-<nombre>.pdf|docx|xlsx|xlsm|png`: el UUID lo hace único y lo comparten los formatos de una misma llamada. */
export const NOMBRE_ARCHIVO_HUGO = String.raw`[0-9a-f-]{36}-[a-z0-9-]{1,80}\.(?:pdf|docx|xlsx|xlsm|png)`;
