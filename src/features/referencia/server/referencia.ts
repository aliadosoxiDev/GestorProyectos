import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { TextPart } from "ai";
import type { CategoriaBiblioteca, EstadoTexto, FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion } from "@/db/schema";
import indiceJson from "../../../../contenido/referencia/indice.json";

/**
 * Biblioteca de referencia de Aliados Oxi: normativa, listas de verificación y
 * plantillas que `pnpm referencia:extraer` deja en `contenido/referencia/`. Cada
 * agente recibe solo lo que le sirve según la modalidad, la opción de
 * vinculación, la fase y la línea de inversión del proyecto. Ver docs/planes/2026-12-biblioteca-referencia-aliados-oxi.md.
 *
 * Los textos se leen del disco: `next.config.ts` los incluye en las funciones
 * que los usan (`outputFileTracingIncludes`).
 */

export type UsoReferencia = "evaluador" | "formulador" | "chat" | "ideador";

type Seccion = { id: string; titulo: string; paginas: [number, number]; tokens: number; ruta: string };

export type DocumentoReferencia = {
  id: string;
  titulo: string;
  /** `concepto`: conceptos de asesores, notas del equipo y observaciones de evaluadores, que solo se suben desde la app. */
  tipo: "normativa" | "lista" | "plantilla" | "ejemplo" | "concepto";
  version: string | null;
  /** BPIN del proyecto, en los proyectos aprobados y las observaciones subidos desde la app. */
  bpin?: string;
  /** Proyecto del que sale, en los mismos documentos que el BPIN. */
  proyecto?: string;
  usos: UsoReferencia[];
  modalidades?: Modalidad[];
  /** Sin el campo, aplica a todas. Las listas de verificación de la ART son de una opción y una fase. */
  opciones?: OpcionVinculacion[];
  fases?: FaseProyecto[];
  descripcion: string;
  /** Nombre del archivo original en la carpeta de la ART. */
  archivo: string;
  /** SHA-256 del archivo original, para reconocerlo si alguien lo sube al expediente. */
  sha256: string;
  tokens: number;
  ruta?: string;
  secciones?: Seccion[];
  /** Categoría de la biblioteca elegida al subirlo. Los del repositorio la deducen de su id y su tipo. */
  categoria?: CategoriaBiblioteca;
  /** Solo en los archivos subidos desde la app: dónde está el original y si ya se extrajo su texto (null: todavía no). */
  subido?: {
    storagePath: string;
    mimeType: string;
    estado: EstadoTexto | null;
    /** Categoría, título y alcance provisionales: Hugo no lo ubicó y nadie lo ha revisado. */
    ubicacionPendiente: boolean;
  };
  /** Presente cuando el documento se sincroniza automáticamente desde una fuente oficial externa (como la ART). */
  sincronizacion?: {
    fuente: string;
    origenUrl: string | null;
    sincronizadoEn: string | null;
    verificadoEn: string | null;
    retirado: boolean;
  };
};

export type IndiceReferencia = { documentos: DocumentoReferencia[] };

export const INDICE = indiceJson as IndiceReferencia;

/** Documento que se parte por línea de inversión. */
export const ANEXO_1 = "anexo-1-requisitos-viabilidad";

/** Sección del Anexo 1 de cada línea de inversión. */
export const SECCION_ANEXO_1: Record<LineaInversion, string> = {
  agua_saneamiento: "01-agua-potable-alcantarillado-y-saneamiento-basico",
  energia: "02-energia",
  salud: "03-salud-publica",
  educacion: "04-educacion-publica",
  bienes_publicos_rurales: "05-bienes-publicos-rurales-e-infraestructura-productiva",
  cambio_climatico: "06-adaptacion-al-cambio-climatico-y-gestion-del-riesgo-y-pago",
  tic: "07-tecnologias-de-informacion-y-las-comunicaciones",
  transporte: "08-infraestructura-de-transporte",
  cultura: "09-infraestructura-cultural",
  deporte: "10-infraestructura-deportiva",
  seguridad_alimentaria: "11-seguridad-alimentaria-y-nutricion",
  negocios_verdes: "12-negocios-verdes",
  justicia: "13-infraestructura-para-el-acceso-a-la-justicia",
  turismo: "14-infraestructura-turistica-sostenible",
};

const POR_HUELLA = new Map(INDICE.documentos.map((d) => [d.sha256, d]));

/**
 * El documento de la biblioteca que es el mismo archivo, o null. Solo por
 * huella exacta: el nombre no basta, porque una entidad puede llamar
 * "Documento técnico" a su propio documento.
 */
export function documentoDeReferencia(sha256: string | null | undefined): DocumentoReferencia | null {
  return (sha256 && POR_HUELLA.get(sha256)) || null;
}

export function documentoPorId(id: string): DocumentoReferencia | null {
  return INDICE.documentos.find((d) => d.id === id) ?? null;
}

/**
 * De dónde salen los requisitos de una lista: la lista de verificación de la
 * ART de esa modalidad, opción y fase, y la normativa propia de la modalidad
 * (el Manual y, en OXI-R, el Decreto 1389). Quedan fuera la normativa común,
 * como el Anexo 1, que se parte por línea de inversión.
 */
export function fuentesDeCatalogo({
  modalidad,
  opcion,
  fase,
}: {
  modalidad: Modalidad;
  opcion: OpcionVinculacion;
  fase: FaseProyecto;
}): { lista: DocumentoReferencia | null; normativa: DocumentoReferencia[] } {
  const aplica = (d: DocumentoReferencia) =>
    (!d.modalidades || d.modalidades.includes(modalidad)) &&
    (!d.opciones || d.opciones.includes(opcion)) &&
    (!d.fases || d.fases.includes(fase));
  return {
    // Solo las listas de una fase: las demás (checklist MGA, tabla de formatos) no son de requisitos habilitantes.
    lista: INDICE.documentos.find((d) => d.tipo === "lista" && d.fases && aplica(d)) ?? null,
    normativa: INDICE.documentos.filter((d) => d.tipo === "normativa" && d.modalidades && aplica(d) && d.ruta),
  };
}

/** Cómo se nombra un documento de la biblioteca ante el modelo y en la interfaz. */
export function nombreReferencia(doc: DocumentoReferencia): string {
  return doc.version ? `${doc.titulo}, versión ${doc.version}` : doc.titulo;
}

/** Un texto de la biblioteca listo para mandar: un documento entero o una sección. */
export type PiezaReferencia = {
  id: string;
  titulo: string;
  tipo: DocumentoReferencia["tipo"];
  version: string | null;
  paginas: [number, number] | null;
  tokens: number;
  /** Relativa a `contenido/referencia`, o `app/<id>` en un archivo subido desde la app (ver `leerTexto` en `indice.ts`). */
  ruta: string;
};

export type SeleccionReferencia = {
  piezas: PiezaReferencia[];
  tokens: number;
  /** Títulos de lo que aplicaba pero no cupo en `maxTokens`. */
  omitidas: string[];
  /**
   * Si va la sección del Anexo 1 de la línea de inversión. `sin_linea`: el
   * proyecto no la tiene registrada. `no_cupo`: la tiene, pero no cupo en
   * `maxTokens`.
   */
  seccionSectorial: "incluida" | "sin_linea" | "no_cupo";
};

const ORDEN_TIPO: Record<DocumentoReferencia["tipo"], number> = { normativa: 0, lista: 1, plantilla: 2, ejemplo: 3, concepto: 4 };

/**
 * Lo que recibe un agente para un proyecto: los documentos marcados para su
 * uso, su modalidad, su opción de vinculación y su fase, y del Anexo 1 solo
 * la sección de la línea de inversión.
 *
 * Si no cabe todo en `maxTokens`, entra primero lo más corto (listas,
 * plantillas, la sección sectorial) y se omite lo más largo. El orden de
 * salida es fijo (normativa, listas, plantillas) para que proyectos de la
 * misma modalidad, opción, fase y línea compartan el prefijo en el caché.
 */
export function seleccionarReferencia(
  indice: IndiceReferencia,
  {
    uso,
    modalidad,
    opcion,
    fase,
    linea,
    maxTokens,
  }: {
    uso: UsoReferencia;
    /** Null en ideación sin modalidad elegida: entra la normativa de todas, para no inclinar la elección. */
    modalidad: Modalidad | null;
    /** Null en ideación: quedan fuera los documentos de una sola opción. */
    opcion: OpcionVinculacion | null;
    /** Null en ideación: quedan fuera los documentos de una sola fase. */
    fase: FaseProyecto | null;
    linea: LineaInversion | null;
    maxTokens: number;
  },
): SeleccionReferencia {
  const candidatas: PiezaReferencia[] = [];
  for (const doc of indice.documentos) {
    if (!doc.usos.includes(uso)) continue;
    if (modalidad && doc.modalidades && !doc.modalidades.includes(modalidad)) continue;
    if (doc.opciones && (!opcion || !doc.opciones.includes(opcion))) continue;
    if (doc.fases && (!fase || !doc.fases.includes(fase))) continue;
    const base = { tipo: doc.tipo, version: doc.version };
    if (doc.secciones) {
      const seccion = linea && doc.id === ANEXO_1 ? doc.secciones.find((s) => s.id === SECCION_ANEXO_1[linea]) : undefined;
      if (seccion) {
        candidatas.push({
          ...base,
          id: `${doc.id}/${seccion.id}`,
          titulo: `${doc.titulo}. ${seccion.titulo}`,
          paginas: seccion.paginas,
          tokens: seccion.tokens,
          ruta: seccion.ruta,
        });
      }
      continue;
    }
    if (doc.ruta) candidatas.push({ ...base, id: doc.id, titulo: doc.titulo, paginas: null, tokens: doc.tokens, ruta: doc.ruta });
  }

  const elegidas = new Set<string>();
  let tokens = 0;
  for (const p of [...candidatas].sort((a, b) => a.tokens - b.tokens)) {
    if (tokens + p.tokens > maxTokens) continue;
    elegidas.add(p.id);
    tokens += p.tokens;
  }

  const sectorial = candidatas.find((p) => p.id.startsWith(`${ANEXO_1}/`));
  return {
    piezas: candidatas.filter((p) => elegidas.has(p.id)).sort((a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo]),
    tokens,
    omitidas: candidatas.filter((p) => !elegidas.has(p.id)).map((p) => p.titulo),
    seccionSectorial: !sectorial ? "sin_linea" : elegidas.has(sectorial.id) ? "incluida" : "no_cupo",
  };
}

const DIR = path.join(process.cwd(), "contenido/referencia");
/** Los textos no cambian mientras corre el servidor: se leen una vez. */
const textos = new Map<string, Promise<string>>();

/** Texto de una pieza de la biblioteca, relativo a `contenido/referencia`. */
export function leerTextoReferencia(ruta: string): Promise<string> {
  let texto = textos.get(ruta);
  if (!texto) {
    texto = readFile(path.join(DIR, ruta), "utf8");
    // Si falla, se olvida para reintentar en la próxima llamada.
    texto.catch(() => textos.delete(ruta));
    textos.set(ruta, texto);
  }
  return texto;
}

const AVISO_SIN_SECCION: Record<Exclude<SeleccionReferencia["seccionSectorial"], "incluida">, string> = {
  sin_linea:
    "[El proyecto no tiene línea de inversión registrada: no se incluyen los requisitos sectoriales del Anexo 1. " +
    "No des por cumplidos ni por faltantes requisitos sectoriales específicos: dilo en el requisito sectorial y pide que se registre la línea.]",
  no_cupo:
    "[La sección del Anexo 1 de la línea de inversión del proyecto no cupo en esta llamada: no tienes a la vista los requisitos sectoriales. " +
    "No des por cumplidos ni por faltantes requisitos sectoriales específicos: dilo en el requisito sectorial.]",
};

/**
 * Partes de la biblioteca para el prompt. Cada documento lleva un encabezado
 * con su título, versión y páginas para que el modelo cite la norma.
 */
export async function partesDeReferencia(
  seleccion: SeleccionReferencia,
  {
    avisoSinSeccion = true,
  }: {
    /** El aviso habla de requisitos sectoriales. En ideación, sin línea, no aplica: el agente la propone. */
    avisoSinSeccion?: boolean;
  } = {},
): Promise<TextPart[]> {
  const partes: TextPart[] = [
    {
      type: "text",
      text:
        "=== BIBLIOTECA DE REFERENCIA DE ALIADOS OXI ===\n" +
        "Normativa, listas de verificación y plantillas vigentes. Dicen qué se exige y cómo debe verse cada " +
        "documento. NO son parte del expediente del proyecto: no las cites como soporte de un requisito.",
    },
  ];
  const textosPiezas = await Promise.all(seleccion.piezas.map((p) => leerTextoReferencia(p.ruta)));
  for (const [i, p] of seleccion.piezas.entries()) {
    const detalle = [p.tipo, p.version && `versión ${p.version}`, p.paginas && `páginas ${p.paginas[0]} a ${p.paginas[1]}`]
      .filter(Boolean)
      .join(", ");
    partes.push({ type: "text", text: `--- Referencia: ${p.titulo} (${detalle}) ---\n${textosPiezas[i]}` });
  }
  if (seleccion.seccionSectorial !== "incluida" && (avisoSinSeccion || seleccion.seccionSectorial === "no_cupo")) {
    partes.push({ type: "text", text: AVISO_SIN_SECCION[seleccion.seccionSectorial] });
  }
  if (seleccion.omitidas.length > 0) {
    partes.push({
      type: "text",
      text: `[No cupieron en esta llamada y no los tienes a la vista: ${seleccion.omitidas.join("; ")}.]`,
    });
  }
  return partes;
}
