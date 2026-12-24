import { z } from "zod";
import { MAX_TAMANO_DOCUMENTO, TIPOS_PERMITIDOS } from "./domain/archivos-admitidos";

export const archivoSchema = z.object({
  proyectoId: z.uuid(),
  nombre: z.string().trim().min(1).max(255),
  mimeType: z.enum(TIPOS_PERMITIDOS, { error: "Tipo de archivo no soportado" }),
  tamanoBytes: z.number().int().positive().max(MAX_TAMANO_DOCUMENTO, "Máximo 50 MB por archivo"),
});

/** SHA-256 de un archivo en hexadecimal, como lo calcula el navegador al subirlo. */
export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, "Huella de archivo inválida");

/** Un documento nuevo antes de subirlo: con su huella, el servidor rechaza una copia de otro del expediente. */
export const prepararSubidaSchema = archivoSchema.extend({ sha256: sha256Schema.nullable().default(null) });

export const registrarDocumentoSchema = archivoSchema.extend({
  storagePath: z.string().min(1),
  sha256: sha256Schema.nullable().default(null),
  /** Documento del expediente al que este archivo reemplaza con una versión nueva. Sin él, es un documento nuevo. */
  reemplazaA: z.uuid().nullable().default(null),
});

/** Carpeta de Google Drive elegida antes de crear el proyecto para que Hugo la lea y quede vinculada al crearlo. */
export const carpetaDriveBorradorSchema = z.object({
  enlace: z.string().trim().min(1).max(500),
  carpetaId: z.string().trim().min(10).max(200),
  nombre: z.string().trim().min(1).max(255),
  archivos: z.number().int().nonnegative(),
});

export type CarpetaDriveBorrador = z.infer<typeof carpetaDriveBorradorSchema>;
