import { z } from "zod";
import { archivoSchema } from "@/features/expediente/schemas";
import { MAX_NOMBRE_CORTO } from "./domain/identidad";
import { municipiosDe, NOMBRES_DEPARTAMENTOS } from "@/features/catalogos/divipola";
import { ESTADOS_ASISTENTE } from "./domain/estados";
import { FASES } from "@/features/catalogos/fases";
import { LINEAS_INVERSION, lineasAdmitidas } from "@/features/catalogos/lineas-inversion";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { ORIGENES } from "@/features/catalogos/origenes";
import { TIPOLOGIAS_IDS, tipologiasDe } from "@/features/catalogos/tipologias";
import { TIPOS } from "@/features/catalogos/tipos-intervencion";

const opcional = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);

/** Un enum que puede llegar vacío: en ideación la clasificación normativa aún no se elige. */
const enumOpcional = <const T extends readonly [string, ...string[]]>(valores: T, error: string) =>
  z
    .enum(valores, { error })
    .or(z.literal(""))
    .optional()
    .transform((v) => (v || null) as T[number] | null);

/** Un departamento adicional con sus municipios y su entidad beneficiaria. */
export const territorioSchema = z.object({
  departamento: z.string().trim().refine((v) => NOMBRES_DEPARTAMENTOS.includes(v), "Elige el departamento de cada territorio"),
  municipios: z
    .array(z.string().trim().min(1).max(100))
    .max(200)
    .transform((v) => [...new Set(v)]),
  entidad: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .transform((v) => v || null)
    .refine((v) => v === null || v.length >= 3, "La entidad debe tener mínimo 3 caracteres"),
});

/**
 * Campos del proyecto sin las reglas que cruzan campos, para poder hacer `.pick()`.
 * La clasificación normativa y la entidad son opcionales aquí: cuáles se
 * exigen depende de la etapa (ver `exigirPorEtapa`).
 */
export const camposProyectoSchema = z.object({
  nombre: z.string().trim().min(3, "Mínimo 3 caracteres"),
  /** Ideación al crearlo. Estructuración cuando el asistente lo pasa de etapa con la idea aprobada. */
  estado: z.enum(ESTADOS_ASISTENTE, { error: "Etapa inválida" }),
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
  /** Los demás departamentos, si cubre más de uno. Cada uno con su entidad beneficiaria. */
  otrosTerritorios: z.array(territorioSchema).max(NOMBRES_DEPARTAMENTOS.length).optional().transform((v) => v ?? []),
  /** En ideación es la necesidad o el problema que atiende, y se exige. */
  descripcion: opcional(5000),
  /** Define los requisitos sectoriales del Anexo 1 que se le exigen. */
  lineaInversion: enumOpcional(LINEAS_INVERSION, "Elige la línea de inversión"),
  /** Dentro de la línea, separa los requisitos sectoriales de obra de los de dotación. */
  tipoIntervencion: enumOpcional(TIPOS, "Elige el tipo de intervención"),
  /** Tipología del Anexo 1 dentro de la línea. Solo en las líneas que la distinguen (ver `tipologias.ts`). */
  tipologia: enumOpcional(TIPOLOGIAS_IDS, "Elige la tipología"),
  /** Código del Banco de Proyectos, p. ej. 2025000040013. Opcional al crear. */
  bpin: opcional(20).refine((v) => v === null || /^\d{13,14}$/.test(v), "El BPIN son 13 o 14 números, sin espacios ni guiones"),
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
 * estado: el nombre definitivo, el ID MGA y el BPIN que llegan al registrarlo, el
 * contribuyente cuando se consigue y la fecha real de radicación.
 */
export const datosRegistroSchema = camposProyectoSchema
  .pick({ nombre: true, bpin: true, contribuyente: true })
  .extend({
    /** Vacío, Hugo propone uno. */
    nombreCorto: opcional(MAX_NOMBRE_CORTO),
    /** El que da la MGA al crear el proyecto, p. ej. 1897046. Más corto que el BPIN. */
    idMga: opcional(12).refine((v) => v === null || /^\d+$/.test(v), "Solo números, sin espacios ni guiones"),
    radicadoEn: fechaDia.refine((v) => v === null || v <= new Date().toISOString().slice(0, 10), "La radicación no puede ser en el futuro"),
  });

/** Los departamentos adicionales no se repiten, sus municipios son suyos y fuera de ideación cada uno tiene entidad. */
function revisarOtrosTerritorios(d: Pick<CamposProyecto, "estado" | "departamento" | "otrosTerritorios">, ctx: z.RefinementCtx) {
  const error = (message: string) => ctx.addIssue({ code: "custom", path: ["otrosTerritorios"], message });
  if (d.otrosTerritorios.length > 0 && !d.departamento) error("Elige primero el departamento principal");
  const vistos = new Set([d.departamento]);
  for (const t of d.otrosTerritorios) {
    if (vistos.has(t.departamento)) error(`${t.departamento} está repetido`);
    vistos.add(t.departamento);
    if (!t.municipios.every((m) => municipiosDe(t.departamento).includes(m))) error(`Elige municipios de ${t.departamento}`);
    if (d.estado !== "ideacion" && !t.entidad) error(`Escribe la entidad beneficiaria de ${t.departamento}`);
  }
}

/**
 * Departamento y municipios salen del catálogo DIVIPOLA, y los municipios
 * deben ser de ese departamento. La línea de inversión debe admitirla la
 * modalidad con la opción de vinculación elegida. Lo que se exige depende de
 * la etapa (`exigirPorEtapa`).
 */
export const crearProyectoSchema = camposProyectoSchema
  .superRefine(exigirPorEtapa(TODOS_LOS_EXIGIDOS))
  .superRefine(revisarOtrosTerritorios)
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

/** Un archivo que se sube para que Hugo llene el formulario antes de crear el proyecto. */
export const archivoBorradorSchema = archivoSchema.omit({ proyectoId: true }).extend({ borradorId: z.uuid() });

/** Un archivo de borrador ya subido: lo que Hugo lee y lo que pasa al expediente al crear el proyecto. */
export const archivoLeidoSchema = archivoSchema.omit({ proyectoId: true }).extend({
  storagePath: z.string().min(1).max(600),
  /** Cuándo se subió, en milisegundos. Falta en los borradores guardados antes de que tuvieran vencimiento. */
  subidoEn: z.number().optional(),
});

export const leerExpedienteSchema = z
  .object({
    archivos: z.array(archivoLeidoSchema).max(60).default([]),
    carpetaDriveId: z.string().trim().min(10).max(200).optional(),
  })
  .refine((d) => d.archivos.length > 0 || Boolean(d.carpetaDriveId), "Faltan documentos para leer.");
