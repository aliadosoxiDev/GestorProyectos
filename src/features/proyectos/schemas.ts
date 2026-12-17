import { z } from "zod";
import { municipiosDe, NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { ESTADOS_INICIALES } from "./domain/estados";
import { FASES } from "@/features/catalogos/fases";
import { LINEAS_INVERSION, lineasAdmitidas } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES } from "@/features/catalogos/origenes";
import { TIPOLOGIAS_IDS, tipologiasDe } from "@/features/catalogos/tipologias";
import { TIPOS } from "@/features/catalogos/tipos-intervencion";
import { extensionArchivo, MIME_POR_EXTENSION_HOJA, MIMES_HOJA_CALCULO } from "@/lib/hojas-calculo";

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
  ...MIMES_HOJA_CALCULO,
] as const;

/** Tipo que corresponde a cada extensión admitida. */
const MIME_POR_EXTENSION: Record<string, (typeof TIPOS_PERMITIDOS)[number]> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/markdown",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ...MIME_POR_EXTENSION_HOJA,
};

/** Lo que admite el selector de archivos: tipos y extensiones, porque no todo sistema reconoce el tipo de un .xlsb o un .md. */
export const ACEPTA_DOCUMENTOS = [...TIPOS_PERMITIDOS, ...Object.keys(MIME_POR_EXTENSION).map((e) => `.${e}`)].join(",");

/**
 * Tipo con que se valida y se guarda un archivo. El navegador lo deja vacío o
 * genérico con extensiones que el sistema no conoce (.xlsb, .xlsm o .md en
 * algunos equipos), así que en ese caso se deduce de la extensión.
 */
export function tipoDeArchivo(nombre: string, tipo: string): string {
  if ((TIPOS_PERMITIDOS as readonly string[]).includes(tipo)) return tipo;
  return MIME_POR_EXTENSION[extensionArchivo(nombre)] ?? tipo;
}

const opcional = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

/** Un enum que puede llegar vacío: en ideación la clasificación normativa aún no se elige. */
const enumOpcional = <const T extends readonly [string, ...string[]]>(valores: T, error: string) =>
  z
    .enum(valores, { error })
    .or(z.literal(""))
    .optional()
    .transform((v) => (v || null) as T[number] | null);

/**
 * Campos del proyecto sin las reglas que cruzan campos, para poder hacer `.pick()`.
 * La clasificación normativa y la entidad son opcionales aquí: cuáles se
 * exigen depende de la etapa (ver `exigirPorEtapa`).
 */
export const camposProyectoSchema = z.object({
  nombre: z.string().trim().min(3, "Mínimo 3 caracteres").max(300),
  /** Etapa en que ya va el proyecto al crearlo: ideación, estructuración o formulación. */
  estado: z.enum(ESTADOS_INICIALES, { error: "Elige en qué etapa va el proyecto" }),
  /** Si lo idea Aliados Oxi o llega formulado por un tercero. Le da contexto a Hugo. */
  origen: z.enum(ORIGENES, { error: "Elige de dónde viene el proyecto" }),
  /** Quién lo formuló, si viene de un tercero. Se ignora en un proyecto propio. */
  formuladoPor: opcional(200),
  /** Define el catálogo de requisitos y la normativa con que se evalúa. */
  modalidad: enumOpcional(MODALIDADES, "Elige la modalidad"),
  /** Con modalidad y fase elige el catálogo de requisitos. En la ordinaria cambia las líneas admitidas. */
  opcion: enumOpcional(OPCIONES, "Elige la opción de vinculación"),
  /** Fase de presentación: cambia la carta, la lista de verificación y los requisitos sectoriales. */
  fase: enumOpcional(FASES, "Elige la fase de presentación"),
  /** Entidad territorial beneficiaria. Quien presenta es el contribuyente con Aliados Oxi. */
  entidad: opcional(200).refine((v) => v === null || v.length >= 3, "Mínimo 3 caracteres"),
  /** Contribuyente que financia y presenta el proyecto. Muchas veces aún no se conoce al estructurarlo. */
  contribuyente: opcional(200),
  departamento: opcional(100).refine((v) => v === null || NOMBRES_DEPARTAMENTOS.includes(v), "Elige un departamento de la lista"),
  /** Municipios que cubre. Vacío si es de todo el departamento o aún no se sabe. */
  municipios: z
    .array(z.string().trim().min(1).max(100))
    .max(200)
    .optional()
    .transform((v) => [...new Set(v ?? [])]),
  /** En ideación es la necesidad o el problema que atiende, y se exige. */
  descripcion: opcional(5000),
  /** Define los requisitos sectoriales del Anexo 1 que se le exigen. */
  lineaInversion: enumOpcional(LINEAS_INVERSION, "Elige la línea de inversión"),
  /** Dentro de la línea, separa los requisitos sectoriales de obra de los de dotación. */
  tipoIntervencion: enumOpcional(TIPOS, "Elige el tipo de intervención"),
  /** Tipología del Anexo 1 dentro de la línea. Solo en las líneas que la distinguen (ver `tipologias.ts`). */
  tipologia: enumOpcional(TIPOLOGIAS_IDS, "Elige la tipología"),
  /** Código del Banco de Proyectos, p. ej. 2025000040013. Opcional al crear. */
  bpin: opcional(20).refine((v) => v === null || /^\d+$/.test(v), "Solo números, sin espacios ni guiones"),
});

type CamposProyecto = z.output<typeof camposProyectoSchema>;

/** Lo que se exige fuera de ideación, con el mensaje para cada campo vacío. */
export const EXIGIDOS_AL_ESTRUCTURAR = {
  modalidad: "Elige la modalidad",
  opcion: "Elige la opción de vinculación",
  fase: "Elige la fase de presentación",
  lineaInversion: "Elige la línea de inversión",
  tipoIntervencion: "Elige el tipo de intervención",
  entidad: "Elige la entidad beneficiaria",
} as const satisfies Partial<Record<keyof CamposProyecto, string>>;

type CampoExigido = keyof typeof EXIGIDOS_AL_ESTRUCTURAR | "descripcion";

/**
 * En ideación se parte de cero: basta con la necesidad que atiende. Desde
 * estructuración el expediente se evalúa contra un catálogo, así que se exige
 * la clasificación normativa y la entidad beneficiaria. `campos` limita la
 * regla a los que están en pantalla (un paso del asistente).
 */
export function exigirPorEtapa(campos: readonly CampoExigido[]) {
  return (d: Partial<CamposProyecto>, ctx: z.RefinementCtx) => {
    if (d.estado === "ideacion") {
      if (campos.includes("descripcion") && !d.descripcion) {
        ctx.addIssue({ code: "custom", path: ["descripcion"], message: "Cuenta qué necesidad o problema atiende" });
      }
      return;
    }
    for (const [campo, mensaje] of Object.entries(EXIGIDOS_AL_ESTRUCTURAR) as [keyof typeof EXIGIDOS_AL_ESTRUCTURAR, string][]) {
      if (campos.includes(campo) && !d[campo]) ctx.addIssue({ code: "custom", path: [campo], message: mensaje });
    }
  };
}

const TODOS_LOS_EXIGIDOS = [...(Object.keys(EXIGIDOS_AL_ESTRUCTURAR) as CampoExigido[]), "descripcion"] as const;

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
 * modalidad con la opción de vinculación elegida. Lo que se exige depende de
 * la etapa (`exigirPorEtapa`).
 */
export const crearProyectoSchema = camposProyectoSchema
  .superRefine(exigirPorEtapa(TODOS_LOS_EXIGIDOS))
  .refine((d) => d.municipios.every((m) => municipiosDe(d.departamento).includes(m)), {
    path: ["municipios"],
    message: "Elige municipios del departamento",
  })
  .refine((d) => !d.lineaInversion || !d.modalidad || !d.opcion || lineasAdmitidas(d.modalidad, d.opcion).includes(d.lineaInversion), {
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

/** SHA-256 de un archivo en hexadecimal, como lo calcula el navegador al subirlo. */
export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, "Huella de archivo inválida");

export const registrarDocumentoSchema = archivoSchema.extend({
  storagePath: z.string().min(1),
  sha256: sha256Schema.nullable().default(null),
  /** Documento del expediente al que este archivo reemplaza con una versión nueva. Sin él, es un documento nuevo. */
  reemplazaA: z.uuid().nullable().default(null),
});

/** Un archivo que se sube para que Hugo llene el formulario antes de crear el proyecto. */
export const archivoBorradorSchema = archivoSchema.omit({ proyectoId: true }).extend({ borradorId: z.uuid() });

/** Un archivo de borrador ya subido: lo que Hugo lee y lo que pasa al expediente al crear el proyecto. */
export const archivoLeidoSchema = archivoSchema.omit({ proyectoId: true }).extend({ storagePath: z.string().min(1).max(600) });

/** Carpeta de Google Drive elegida antes de crear el proyecto para que Hugo la lea y quede vinculada al crearlo. */
export const carpetaDriveBorradorSchema = z.object({
  enlace: z.string().trim().min(1).max(500),
  carpetaId: z.string().trim().min(10).max(200),
  nombre: z.string().trim().min(1).max(255),
  archivos: z.number().int().nonnegative(),
});

export type CarpetaDriveBorrador = z.infer<typeof carpetaDriveBorradorSchema>;

export const leerExpedienteSchema = z
  .object({
    archivos: z.array(archivoLeidoSchema).max(60).default([]),
    carpetaDriveId: z.string().trim().min(10).max(200).optional(),
  })
  .refine((d) => d.archivos.length > 0 || Boolean(d.carpetaDriveId), "Faltan documentos para leer.");
