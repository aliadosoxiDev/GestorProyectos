import { z } from "zod";
import { municipiosDe, NOMBRES_DEPARTAMENTOS } from "./divipola";
import { FASES } from "./fases";
import { LINEAS_INVERSION, lineasAdmitidas } from "./lineas-inversion";
import { MODALIDADES } from "./modalidades";
import { OPCIONES } from "./opciones-vinculacion";
import { TIPOS } from "./tipos-intervencion";

export const MAX_TAMANO_DOCUMENTO = 50 * 1024 * 1024; // 50 MB

export const TIPOS_PERMITIDOS = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
  "text/markdown",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

const opcional = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

/** Campos del proyecto sin la regla que cruza departamento y municipio, para poder hacer `.pick()`. */
export const camposProyectoSchema = z.object({
  nombre: z.string().trim().min(3, "Mínimo 3 caracteres").max(300),
  /** Define el catálogo de requisitos y la normativa con que se evalúa. */
  modalidad: z.enum(MODALIDADES, { error: "Elige la modalidad" }),
  /** Con modalidad y fase elige el catálogo de requisitos. En la ordinaria cambia las líneas admitidas. */
  opcion: z.enum(OPCIONES, { error: "Elige la opción de vinculación" }),
  /** Fase en que se presenta: cambia la carta, la lista de verificación y los requisitos sectoriales. */
  fase: z.enum(FASES, { error: "Elige la fase" }),
  entidad: z.string().trim().min(1, "Elige la entidad").min(3, "Mínimo 3 caracteres").max(200),
  departamento: opcional(100).refine((v) => v === null || NOMBRES_DEPARTAMENTOS.includes(v), "Elige un departamento de la lista"),
  municipio: opcional(100),
  descripcion: opcional(5000),
  /** Define los requisitos sectoriales del Anexo 1 que se le exigen. */
  lineaInversion: z.enum(LINEAS_INVERSION, { error: "Elige la línea de inversión" }),
  /** Dentro de la línea, separa los requisitos sectoriales de obra de los de dotación. */
  tipoIntervencion: z.enum(TIPOS, { error: "Elige el tipo de intervención" }),
  /** Código del Banco de Proyectos, p. ej. 2025000040013. Opcional al crear. */
  bpin: opcional(20).refine((v) => v === null || /^\d+$/.test(v), "Solo números, sin espacios ni guiones"),
});

/**
 * Departamento y municipio salen del catálogo DIVIPOLA, y el municipio debe ser
 * de ese departamento. La línea de inversión debe admitirla la modalidad con
 * la opción de vinculación elegida.
 */
export const crearProyectoSchema = camposProyectoSchema
  .refine((d) => d.municipio === null || municipiosDe(d.departamento).includes(d.municipio), {
    path: ["municipio"],
    message: "Elige un municipio del departamento",
  })
  .refine((d) => lineasAdmitidas(d.modalidad, d.opcion).includes(d.lineaInversion), {
    path: ["lineaInversion"],
    message: "Esa línea no aplica a la modalidad y la opción elegidas",
  });

export const archivoSchema = z.object({
  proyectoId: z.uuid(),
  nombre: z.string().trim().min(1).max(255),
  mimeType: z.enum(TIPOS_PERMITIDOS, { error: "Tipo de archivo no soportado" }),
  tamanoBytes: z.number().int().positive().max(MAX_TAMANO_DOCUMENTO, "Máximo 50 MB por archivo"),
});

export const registrarDocumentoSchema = archivoSchema.extend({ storagePath: z.string().min(1) });
