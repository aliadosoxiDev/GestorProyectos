/** Lo más que se lee de una ejecución: 30 MB de archivos en base64 y el texto. */
export const MAX_RESPUESTA = 45 * 1024 * 1024;

/** El sandbox no abrió o murió antes de responder (sin Docker, sin imagen, sin cupo, sin memoria). */
export class SandboxNoDisponibleError extends Error {}
