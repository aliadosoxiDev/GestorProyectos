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

/** El nombre sin el UUID que lo hace único. */
export const nombreVisible = (archivo: string) => archivo.slice(37);

/** La descarga se añade desde el resultado real, incluso si Hugo omite el enlace. */
export function enlaceDocumento(salida: unknown) {
  const resultado = archivoHugo.safeParse(salida);
  if (!resultado.success) return "";
  const { carpeta, archivo } = resultado.data;
  return `[Descargar ${nombreVisible(archivo)}](/api/documentos-hugo/${carpeta}/${archivo})`;
}
