import "server-only";
import type { TextPart } from "ai";
import type { CategoriaBiblioteca, EstadoTexto, FaseProyecto, LineaInversion, Modalidad, OpcionVinculacion, UsoReferencia } from "@/db/schema";
import { esAnexo1, seccionDeLinea } from "../domain/anexo-1";
import { leerTextos } from "./indice";

/**
 * Biblioteca de referencia de Aliados Oxi: normativa, listas de verificación,
 * plantillas y ejemplos. Vive entera en la base (`documentos_biblioteca`): los
 * documentos de la ART se sincronizan desde sus páginas oficiales y los demás
 * los administra el equipo desde la app. Cada agente recibe solo lo que le
 * sirve según la modalidad, la opción de vinculación, la fase y la línea de
 * inversión del proyecto. El índice se arma en `indice.ts`.
 */

export type { UsoReferencia };

type Seccion = { id: string; titulo: string; paginas: [number, number]; tokens: number; ruta: string };

export type DocumentoReferencia = {
  id: string;
  titulo: string;
  /** `concepto`: conceptos de asesores, notas del equipo y observaciones de evaluadores. */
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
  /** Nombre del archivo original. */
  archivo: string;
  /** Cuándo entró a la biblioteca (ISO). */
  agregadoEn?: string;
  /** SHA-256 del archivo original, para reconocerlo si alguien lo sube al expediente. */
  sha256: string;
  tokens: number;
  /** De dónde se lee su texto (ver `leerTexto`). Falta si no tiene texto o si se lee por secciones. */
  ruta?: string;
  secciones?: Seccion[];
  categoria: CategoriaBiblioteca;
  /** Dónde está el original y si ya se extrajo su texto (null: todavía no). */
  subido: {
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

/**
 * De dónde salen los requisitos de una lista: la lista de verificación de la
 * ART de esa modalidad, opción y fase, y la normativa propia de la modalidad
 * (el Manual y, en OXI-R, el Decreto 1389). Quedan fuera la normativa común,
 * como el Anexo 1, que se parte por línea de inversión.
 */
export function fuentesDeCatalogo(
  indice: IndiceReferencia,
  {
    modalidad,
    opcion,
    fase,
  }: {
    modalidad: Modalidad;
    opcion: OpcionVinculacion;
    fase: FaseProyecto;
  },
): { lista: DocumentoReferencia | null; normativa: DocumentoReferencia[] } {
  const aplica = (d: DocumentoReferencia) =>
    (!d.modalidades || d.modalidades.includes(modalidad)) &&
    (!d.opciones || d.opciones.includes(opcion)) &&
    (!d.fases || d.fases.includes(fase));
  // Solo los que leen los agentes: un archivo que el equipo subió para Hugo no es una fuente del catálogo.
  const deAgentes = indice.documentos.filter((d) => d.usos.some((u) => u !== "chat"));
  return {
    // Solo las listas de una fase: las demás (checklist MGA, tabla de formatos) no son de requisitos habilitantes.
    lista: deAgentes.find((d) => d.tipo === "lista" && d.fases && d.ruta && aplica(d)) ?? null,
    normativa: deAgentes.filter((d) => d.tipo === "normativa" && d.modalidades && aplica(d) && d.ruta),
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
  /** `app/<id>` o `app/<id>/<seccion>` (ver `leerTexto` en `indice.ts`). */
  ruta: string;
  /** SHA-256 del archivo de donde sale: cambia cuando la ART publica una versión nueva. */
  sha256: string;
  /** La ART lo quitó de su página: sigue en la biblioteca, pero puede no estar vigente. */
  retirado: boolean;
};

export type SeleccionReferencia = {
  piezas: PiezaReferencia[];
  tokens: number;
  /** Títulos de lo que aplicaba pero no cupo en `maxTokens`. */
  omitidas: string[];
  /**
   * Si va la sección del Anexo 1 de la línea de inversión. `sin_linea`: el
   * proyecto no la tiene registrada. `sin_seccion`: el Anexo 1 de su
   * modalidad no trae esa línea (o no se pudo partir). `no_cupo`: la tiene,
   * pero no cupo en `maxTokens`.
   */
  seccionSectorial: "incluida" | "sin_linea" | "sin_seccion" | "no_cupo";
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
  let conSectorial = false;
  for (const doc of indice.documentos) {
    if (!doc.usos.includes(uso)) continue;
    if (modalidad && doc.modalidades && !doc.modalidades.includes(modalidad)) continue;
    if (doc.opciones && (!opcion || !doc.opciones.includes(opcion))) continue;
    if (doc.fases && (!fase || !doc.fases.includes(fase))) continue;
    const base = { tipo: doc.tipo, version: doc.version, sha256: doc.sha256, retirado: Boolean(doc.sincronizacion?.retirado) };
    if (esAnexo1(doc.id)) {
      // Del Anexo 1 va solo la sección de la línea, y de un solo anexo (sin modalidad entran los dos).
      const seccion = linea && !conSectorial && doc.secciones ? seccionDeLinea(doc.secciones, linea) : undefined;
      if (seccion) {
        conSectorial = true;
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

  const sectorial = candidatas.find((p) => p.id.includes("/") && esAnexo1(p.id.split("/")[0]));
  return {
    piezas: candidatas.filter((p) => elegidas.has(p.id)).sort((a, b) => ORDEN_TIPO[a.tipo] - ORDEN_TIPO[b.tipo]),
    tokens,
    omitidas: candidatas.filter((p) => !elegidas.has(p.id)).map((p) => p.titulo),
    seccionSectorial: sectorial ? (elegidas.has(sectorial.id) ? "incluida" : "no_cupo") : linea ? "sin_seccion" : "sin_linea",
  };
}

const AVISO_SIN_SECCION: Record<Exclude<SeleccionReferencia["seccionSectorial"], "incluida">, string> = {
  sin_linea:
    "[El proyecto no tiene línea de inversión registrada: no se incluyen los requisitos sectoriales del Anexo 1. " +
    "No des por cumplidos ni por faltantes requisitos sectoriales específicos: dilo en el requisito sectorial y pide que se registre la línea.]",
  sin_seccion:
    "[La biblioteca no tiene la sección del Anexo 1 de la modalidad para la línea de inversión del proyecto: no tienes a la vista los requisitos sectoriales. " +
    "No des por cumplidos ni por faltantes requisitos sectoriales específicos: dilo en el requisito sectorial.]",
  no_cupo:
    "[La sección del Anexo 1 de la línea de inversión del proyecto no cupo en esta llamada: no tienes a la vista los requisitos sectoriales. " +
    "No des por cumplidos ni por faltantes requisitos sectoriales específicos: dilo en el requisito sectorial.]",
};

/**
 * Un documento que la ART quitó de su página sigue llegando al agente: puede
 * ser una reorganización de la página y no un reemplazo, y quitarlo dejaría
 * al evaluador sin la norma. Va con este aviso para que no lo dé por vigente.
 */
const AVISO_RETIRADO =
  "[La ART ya no publica este documento en su página: puede no estar vigente. " +
  "Úsalo como referencia, pero si un requisito depende solo de él, dilo en la observación.]";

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
  const textos = await leerTextos(seleccion.piezas.map((p) => p.ruta));
  for (const p of seleccion.piezas) {
    const texto = textos.get(p.ruta);
    // Retirado entre leer el índice y su texto: no se manda vacío.
    if (texto === undefined) continue;
    const detalle = [p.tipo, p.version && `versión ${p.version}`, p.paginas && `páginas ${p.paginas[0]} a ${p.paginas[1]}`]
      .filter(Boolean)
      .join(", ");
    const aviso = p.retirado ? `\n${AVISO_RETIRADO}` : "";
    partes.push({ type: "text", text: `--- Referencia: ${p.titulo} (${detalle}) ---${aviso}\n${texto}` });
  }
  if (seleccion.seccionSectorial !== "incluida" && (avisoSinSeccion || seleccion.seccionSectorial !== "sin_linea")) {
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
