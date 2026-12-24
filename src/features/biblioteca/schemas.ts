import { z } from "zod";
import type { FaseProyecto, Modalidad, OpcionVinculacion, UsoReferencia } from "@/db/schema";
import { FASES } from "@/features/catalogos/fases";
import { MODALIDADES } from "@/features/catalogos/modalidades";
import { OPCIONES } from "@/features/catalogos/opciones-vinculacion";
import { extensionArchivo, MIME_POR_EXTENSION_HOJA } from "@/lib/hojas-calculo";
import { ORDEN_CATEGORIAS, esCategoriaDeProyecto, type CategoriaBiblioteca } from "./domain/categorias";

/** Los formatos por los que se puede filtrar la lista. */
export const FORMATOS_FILTRO = ["PDF", "Word", "Excel"] as const;
export type FormatoFiltro = (typeof FORMATOS_FILTRO)[number];

/** Cómo se muestran los archivos en la biblioteca, igual que en Google Drive. */
export const VISTAS_BIBLIOTECA = ["cuadricula", "lista"] as const;
export type VistaBiblioteca = (typeof VISTAS_BIBLIOTECA)[number];

/** Dirección de ordenamiento por nombre. */
export const ORDENES_BIBLIOTECA = ["asc", "desc"] as const;
export type OrdenBiblioteca = (typeof ORDENES_BIBLIOTECA)[number];

/**
 * Qué archivos se ven: sin un campo, no se filtra por él. Modalidad, opción y
 * fase los aplica el servidor. Los demás son de la vista: los aplica la lista en
 * el navegador y van en la URL para que volver del detalle, o el botón Atrás,
 * deje la misma vista. `seccion` abre la pestaña Consultas y `consulta` una de
 * sus fuentes. `ver` muestra todos los archivos sin pasar por una carpeta.
 */
export type FiltroBiblioteca = {
  modalidad?: Modalidad;
  opcion?: OpcionVinculacion;
  fase?: FaseProyecto;
  seccion?: "consultas";
  consulta?: string;
  ver?: "todos";
  categoria?: CategoriaBiblioteca;
  /** Subcarpeta de proyecto dentro de una categoría de proyectos. */
  proyecto?: string;
  formato?: FormatoFiltro;
  vista?: VistaBiblioteca;
  orden?: OrdenBiblioteca;
  q?: string;
};

/** Los campos de `FiltroBiblioteca` que filtra el servidor. */
export type FiltroServidor = Pick<FiltroBiblioteca, "modalidad" | "opcion" | "fase">;

/** Los filtros desde la URL. Un valor que no se reconoce se ignora. */
export const filtroBibliotecaSchema = z.object({
  modalidad: z.enum(MODALIDADES).optional().catch(undefined),
  opcion: z.enum(OPCIONES).optional().catch(undefined),
  fase: z.enum(FASES).optional().catch(undefined),
  seccion: z.literal("consultas").optional().catch(undefined),
  consulta: z.string().max(40).optional().catch(undefined),
  ver: z.literal("todos").optional().catch(undefined),
  categoria: z.enum(ORDEN_CATEGORIAS).optional().catch(undefined),
  proyecto: z
    .string()
    .trim()
    .max(120)
    .optional()
    .transform((v) => v || undefined)
    .catch(undefined),
  formato: z.enum(FORMATOS_FILTRO).optional().catch(undefined),
  vista: z.enum(VISTAS_BIBLIOTECA).optional().catch(undefined),
  orden: z.enum(ORDENES_BIBLIOTECA).optional().catch(undefined),
  q: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => v || undefined)
    .catch(undefined),
});

function queryDeFiltro(filtro: FiltroBiblioteca = {}) {
  const params = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtro)) if (valor) params.set(clave, valor);
  return params.toString();
}

export function hrefBiblioteca(filtro: FiltroBiblioteca = {}) {
  const query = queryDeFiltro(filtro);
  return query ? `/biblioteca?${query}` : "/biblioteca";
}

/** Página en la que abre el documento, al llegar desde un resultado de búsqueda. */
export const paginaDocumentoSchema = z.coerce.number().int().positive().max(100_000).optional().catch(undefined);

export function hrefDocumentoBiblioteca(id: string, filtro: FiltroBiblioteca = {}, pagina?: number | null) {
  const query = [queryDeFiltro(filtro), pagina ? `pagina=${pagina}` : ""].filter(Boolean).join("&");
  const base = `/biblioteca/${encodeURIComponent(id)}`;
  return query ? `${base}?${query}` : base;
}

/** Lo que el texto puede leer: no van imágenes, porque sin OCR Hugo no tendría nada que consultar. */
export const TIPOS_BIBLIOTECA = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  MIME_POR_EXTENSION_HOJA.xlsx,
  // El simulador de Colombia Compra, que Hugo entrega lleno, es un libro con macros.
  MIME_POR_EXTENSION_HOJA.xlsm,
  "text/plain",
  "text/markdown",
] as const;

/** Lo que admite el selector de archivos. */
export const ACEPTA_BIBLIOTECA = ".pdf,.docx,.xlsx,.xlsm,.txt,.md";

/** Algunos navegadores entregan `.md` y `.xlsm` sin tipo, o el de `.xlsm` con otras mayúsculas: lo decide la extensión. */
export function tipoBiblioteca(nombre: string, tipo: string): string {
  const extension = extensionArchivo(nombre);
  if (extension === "xlsm") return MIME_POR_EXTENSION_HOJA.xlsm;
  return tipo || (extension === "md" ? "text/markdown" : "");
}

/** El mismo límite del bucket que el expediente. */
export const MAX_TAMANO_BIBLIOTECA = 50 * 1024 * 1024;

export const archivoBibliotecaSchema = z.object({
  nombre: z.string().trim().min(1).max(255),
  mimeType: z.enum(TIPOS_BIBLIOTECA, { error: "Sube un PDF, Word, Excel o texto" }),
  tamanoBytes: z.number().int().positive().max(MAX_TAMANO_BIBLIOTECA, "Máximo 50 MB por archivo"),
});

/** Sin marcar ninguna, aplica a todas: se guarda null. */
const alcance = <T extends string>(valores: readonly [T, ...T[]]) =>
  z
    .array(z.enum(valores))
    .default([])
    .transform((v) => (v.length > 0 ? [...new Set(v)] : null));

/** Los agentes que pueden leer un documento además de Hugo, en el orden en que se guardan. */
export const AGENTES_LECTORES = ["evaluador", "formulador", "ideador"] as const satisfies readonly UsoReferencia[];

/**
 * Quién lee el documento. Hugo lo lee siempre en el chat: se marca solo a qué
 * agentes les llega además. Se guarda con `chat` y en orden fijo.
 */
export const usosSchema = z
  .array(z.enum(AGENTES_LECTORES))
  .default([])
  .transform((v): UsoReferencia[] => [...AGENTES_LECTORES.filter((a) => v.includes(a)), "chat"]);

/**
 * Código BPIN del Banco de Proyectos (13 o 14 dígitos, empieza por el año). Se
 * aceptan espacios o puntos al escribirlo y se guardan solo los dígitos.
 */
export const bpinSchema = z
  .string()
  .optional()
  .transform((v) => (v ?? "").replace(/[\s.-]/g, ""))
  .pipe(z.string().regex(/^(\d{13,14})?$/, "El BPIN son 13 o 14 dígitos"))
  .transform((v) => v || null);

/** Nombre corto del proyecto: agrupa en una subcarpeta los archivos que salen de él. */
export const proyectoBibliotecaSchema = z
  .string()
  .optional()
  .transform((v) => (v ?? "").replace(/\s+/g, " ").trim())
  .pipe(z.string().max(120, "Máximo 120 caracteres"))
  .transform((v) => v || null);

/** El proyecto solo se guarda en las categorías de proyectos: en las demás no habría subcarpeta que lo muestre. */
export const metadatosBibliotecaSchema = z
  .object({
    titulo: z.string().trim().min(3, "Escribe un título").max(200),
    descripcion: z
      .string()
      .trim()
      .min(15, "Cuenta en una frase para qué sirve: Hugo lo lee para decidir cuándo consultarlo")
      .max(600),
    categoria: z.enum(ORDEN_CATEGORIAS, { error: "Elige una categoría" }),
    version: z
      .string()
      .trim()
      .max(60)
      .optional()
      .transform((v) => v || null),
    bpin: bpinSchema,
    proyecto: proyectoBibliotecaSchema,
    modalidades: alcance(MODALIDADES),
    opciones: alcance(OPCIONES),
    fases: alcance(FASES),
    usos: usosSchema,
  })
  .transform((d) => (esCategoriaDeProyecto(d.categoria) ? d : { ...d, proyecto: null }));

const nombreCarpetaProyecto = z
  .string()
  .transform((v) => v.replace(/\s+/g, " ").trim())
  .pipe(z.string().min(3, "Escribe el nombre del proyecto").max(120, "Máximo 120 caracteres"));

/** Carpeta de proyecto, al crearla a mano. */
export const carpetaProyectoSchema = z.object({
  categoria: z.enum(ORDEN_CATEGORIAS).refine(esCategoriaDeProyecto, "Solo las carpetas de proyectos tienen subcarpetas"),
  nombre: nombreCarpetaProyecto,
});

export type CarpetaProyecto = z.output<typeof carpetaProyectoSchema>;

/**
 * Carpeta abierta al subir un archivo: su categoría y, en las de proyectos, la
 * subcarpeta. El archivo queda ahí y Hugo no la cambia.
 */
export const destinoSubidaSchema = z
  .object({ categoria: z.enum(ORDEN_CATEGORIAS), nombre: nombreCarpetaProyecto.optional() })
  .refine((d) => !d.nombre || esCategoriaDeProyecto(d.categoria), "Solo las carpetas de proyectos tienen subcarpetas");

export type DestinoSubida = z.output<typeof destinoSubidaSchema>;

export type MetadatosBiblioteca = z.output<typeof metadatosBibliotecaSchema>;
/** Lo que propone Hugo al ubicar un archivo: quién lo lee no lo decide él, lo marca el equipo. */
export type UbicacionBiblioteca = Omit<MetadatosBiblioteca, "usos">;
export type ErroresBiblioteca = Partial<Record<keyof z.input<typeof metadatosBibliotecaSchema>, string[]>>;

export const sha256Schema = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .optional();

export const prepararBibliotecaSchema = archivoBibliotecaSchema.extend({ sha256: sha256Schema });
export const registrarBibliotecaSchema = archivoBibliotecaSchema.extend({
  storagePath: z.string().min(1),
  sha256: sha256Schema,
});

/** Nota opcional del equipo para darle contexto a Hugo al subir el archivo. */
export const notaBibliotecaSchema = z
  .string()
  .trim()
  .max(600, "Máximo 600 caracteres")
  .optional()
  .transform((v) => v || undefined);

/** "Concepto_tributario_OXI-R.pdf" → "Concepto tributario OXI-R": título inicial mientras Hugo lee el archivo. */
export function tituloDeArchivo(nombre: string): string {
  const limpio = nombre.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim();
  return limpio.length >= 3 ? limpio.slice(0, 200) : "Documento de referencia";
}
