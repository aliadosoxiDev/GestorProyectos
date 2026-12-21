import { z } from "zod";

/** `personal` para el chat de cada persona o el id del proyecto para los hilos del equipo. */
export const archivoHugo = z.object({
  carpeta: z.union([z.literal("personal"), z.uuid()]),
  archivo: z.string().regex(/^[0-9a-f-]{36}-[a-z0-9-]{1,80}\.(pdf|docx)$/),
});

export type ArchivoHugo = z.infer<typeof archivoHugo>;

/** Carpeta de Storage con los documentos que Hugo generó en los hilos de un proyecto. */
export const carpetaGenerados = (proyectoId: string) => `${proyectoId}/generados`;

export function rutaArchivo({ carpeta, archivo }: ArchivoHugo, usuarioId?: string) {
  if (carpeta !== "personal") return `${carpetaGenerados(carpeta)}/${archivo}`;
  if (!usuarioId) throw new Error("Falta el propietario del archivo");
  return `generados/${usuarioId}/${archivo}`;
}

/**
 * Dónde se guarda lo que Hugo escribió para un documento, junto al archivo:
 * con eso puede cambiarlo después sin reescribirlo entero. Los formatos de una
 * misma llamada comparten el nombre y por eso la misma fuente.
 */
export function rutaFuente(archivo: ArchivoHugo, usuarioId?: string) {
  return rutaArchivo(archivo, usuarioId).replace(/\.(pdf|docx)$/, ".json");
}

/** El archivo de Hugo que nombra un texto: su nombre suelto o su enlace de descarga. */
export function archivoMencionado(texto: string): string | null {
  return texto.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[a-z0-9-]{1,80}\.(pdf|docx)/)?.[0] ?? null;
}

/** El nombre sin el UUID que lo hace único. */
export const nombreVisible = (archivo: string) => archivo.slice(37);

const resultadoHerramienta = z.union([archivoHugo, z.object({ archivos: z.array(archivoHugo) })]);

/**
 * Las descargas de un resultado de generarDocumento, aunque Hugo omita el
 * enlace. Acepta un archivo suelto (los mensajes guardados antes de que la
 * herramienta recibiera varios formatos) o la lista de archivos.
 */
export function enlaceDocumento(salida: unknown) {
  const resultado = resultadoHerramienta.safeParse(salida);
  if (!resultado.success) return "";
  const archivos = "archivos" in resultado.data ? resultado.data.archivos : [resultado.data];
  return archivos
    .map(({ carpeta, archivo }) => `[Descargar ${nombreVisible(archivo)}](/api/documentos-hugo/${carpeta}/${archivo})`)
    .join("\n\n");
}
