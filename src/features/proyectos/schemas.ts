import { z } from "zod";
import { municipiosDe, NOMBRES_DEPARTAMENTOS } from "./divipola";
import { ESTADOS_INICIALES } from "./estados";
import { FASES } from "./fases";
import { LINEAS_INVERSION, lineasAdmitidas } from "./lineas-inversion";
import { MODALIDADES } from "./modalidades";
import { OPCIONES } from "./opciones-vinculacion";
import { ORIGENES } from "./origenes";
import { TIPOLOGIAS_IDS, tipologiasDe } from "./tipologias";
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
  /** Etapa en que ya va el proyecto al crearlo: ideación, estructuración o formulación. */
  estado: z.enum(ESTADOS_INICIALES, { error: "Elige en qué etapa va el proyecto" }),
  /** Si lo idea Aliados Oxi o llega formulado por un tercero. Le da contexto a Hugo. */
  origen: z.enum(ORIGENES, { error: "Elige de dónde viene el proyecto" }),
  /** Quién lo formuló, si viene de un tercero. Se ignora en un proyecto propio. */
  formuladoPor: opcional(200),
  /** Define el catálogo de requisitos y la normativa con que se evalúa. */
  modalidad: z.enum(MODALIDADES, { error: "Elige la modalidad" }),
  /** Con modalidad y fase elige el catálogo de requisitos. En la ordinaria cambia las líneas admitidas. */
  opcion: z.enum(OPCIONES, { error: "Elige la opción de vinculación" }),
  /** Fase de presentación: cambia la carta, la lista de verificación y los requisitos sectoriales. */
  fase: z.enum(FASES, { error: "Elige la fase" }),
  /** Entidad territorial beneficiaria. Quien presenta es el contribuyente con Aliados Oxi. */
  entidad: z.string().trim().min(1, "Elige la entidad beneficiaria").min(3, "Mínimo 3 caracteres").max(200),
  /** Contribuyente que financia y presenta el proyecto. Muchas veces aún no se conoce al estructurarlo. */
  contribuyente: opcional(200),
  departamento: opcional(100).refine((v) => v === null || NOMBRES_DEPARTAMENTOS.includes(v), "Elige un departamento de la lista"),
  /** Municipios que cubre. Vacío si es de todo el departamento o aún no se sabe. */
  municipios: z
    .array(z.string().trim().min(1).max(100))
    .max(200)
    .optional()
    .transform((v) => [...new Set(v ?? [])]),
  descripcion: opcional(5000),
  /** Define los requisitos sectoriales del Anexo 1 que se le exigen. */
  lineaInversion: z.enum(LINEAS_INVERSION, { error: "Elige la línea de inversión" }),
  /** Dentro de la línea, separa los requisitos sectoriales de obra de los de dotación. */
  tipoIntervencion: z.enum(TIPOS, { error: "Elige el tipo de intervención" }),
  /** Tipología del Anexo 1 dentro de la línea. Solo en las líneas que la distinguen (ver `tipologias.ts`). */
  tipologia: z
    .enum(TIPOLOGIAS_IDS, { error: "Elige la tipología" })
    .or(z.literal(""))
    .optional()
    .transform((v) => v || null),
  /** Código del Banco de Proyectos, p. ej. 2025000040013. Opcional al crear. */
  bpin: opcional(20).refine((v) => v === null || /^\d+$/.test(v), "Solo números, sin espacios ni guiones"),
});

/** Fecha de un `<input type="date">`: AAAA-MM-DD. Vacía es null. */
const fechaDia = z
  .string()
  .trim()
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`))), "Fecha inválida");

/**
 * Datos que llegan después de crear el proyecto y se corrigen en cualquier
 * estado: el nombre definitivo y el BPIN que asigna la MGA al registrarlo, el
 * contribuyente cuando se consigue y la fecha real de radicación.
 */
export const datosRegistroSchema = camposProyectoSchema
  .pick({ nombre: true, bpin: true, contribuyente: true })
  .extend({
    radicadoEn: fechaDia.refine((v) => v === null || v <= new Date().toISOString().slice(0, 10), "La radicación no puede ser en el futuro"),
  });

/**
 * Departamento y municipios salen del catálogo DIVIPOLA, y los municipios
 * deben ser de ese departamento. La línea de inversión debe admitirla la
 * modalidad con la opción de vinculación elegida.
 */
export const crearProyectoSchema = camposProyectoSchema
  .refine((d) => d.municipios.every((m) => municipiosDe(d.departamento).includes(m)), {
    path: ["municipios"],
    message: "Elige municipios del departamento",
  })
  .refine((d) => lineasAdmitidas(d.modalidad, d.opcion).includes(d.lineaInversion), {
    path: ["lineaInversion"],
    message: "Esa línea no aplica a la modalidad y la opción elegidas",
  })
  .refine((d) => tipologiaValida(d.lineaInversion, d.tipologia), {
    path: ["tipologia"],
    message: "Elige la tipología de la línea",
  })
  .transform((d) => ({ ...d, formuladoPor: d.origen === "externo" ? d.formuladoPor : null }));

/**
 * Una línea con tipologías exige una de las suyas. Una sin tipologías no
 * lleva ninguna.
 */
export function tipologiaValida(linea: Parameters<typeof tipologiasDe>[0], tipologia: string | null): boolean {
  const posibles: readonly string[] = tipologiasDe(linea);
  return posibles.length === 0 ? tipologia === null : tipologia !== null && posibles.includes(tipologia);
}

/** Elegir o corregir la tipología de un proyecto ya creado. */
export const cambiarTipologiaSchema = z.object({
  proyectoId: z.uuid(),
  tipologia: z.enum(TIPOLOGIAS_IDS, { error: "Elige la tipología" }),
});

export const archivoSchema = z.object({
  proyectoId: z.uuid(),
  nombre: z.string().trim().min(1).max(255),
  mimeType: z.enum(TIPOS_PERMITIDOS, { error: "Tipo de archivo no soportado" }),
  tamanoBytes: z.number().int().positive().max(MAX_TAMANO_DOCUMENTO, "Máximo 50 MB por archivo"),
});

export const registrarDocumentoSchema = archivoSchema.extend({ storagePath: z.string().min(1) });

/** Un archivo que se sube para que Hugo llene el formulario antes de crear el proyecto. */
export const archivoBorradorSchema = archivoSchema.omit({ proyectoId: true }).extend({ borradorId: z.uuid() });

/** Un archivo de borrador ya subido: lo que Hugo lee y lo que pasa al expediente al crear el proyecto. */
export const archivoLeidoSchema = archivoSchema.omit({ proyectoId: true }).extend({ storagePath: z.string().min(1).max(600) });

export const leerExpedienteSchema = z.object({ archivos: z.array(archivoLeidoSchema).min(1).max(60) });
