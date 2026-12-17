import type { CategoriaBiblioteca, DocumentoRequisito } from "@/db/schema";
import type { DocumentoReferencia, UsoReferencia } from "@/features/referencia/server/referencia";

/**
 * De dónde viene un archivo: lo que expiden el Estado y sus entidades (ART,
 * ministerios, decretos) o el conocimiento propio de Aliados Oxi. Decidido con
 * Paula el 2026-12-05 para no mezclar lo obligatorio con lo metodológico.
 */
export const ORIGENES = {
  externa: { nombre: "Normativa y referentes externos", descripcion: "Lo que expiden la ART, los ministerios y el Gobierno nacional, y proyectos aprobados de otras firmas" },
  propia: { nombre: "Conocimiento de Aliados Oxi", descripcion: "Ejemplos, diagnósticos y modelos que preparó la firma" },
} as const;

export type OrigenBiblioteca = keyof typeof ORIGENES;

/**
 * Cómo se agrupan en la biblioteca los archivos: por el uso que se les da al
 * armar un expediente, más fino que el `tipo` del índice (que separa lo que el
 * modelo recibe primero). Los modelos de certificado y los diagnósticos son
 * plantillas en el índice, pero se buscan aparte. Cada categoría es de un solo
 * origen. Los proyectos aprobados de otras firmas y las observaciones de los
 * ministerios los pidió Paula el 2026-12-05: Hugo aprende de ellos los criterios
 * de cada línea (ver docs/producto/criterios.md). Los proyectos completados por
 * la firma tienen su propia carpeta desde el 2026-12-15, y los precios de
 * referencia (APU de las gobernaciones, acuerdos marco) también, porque Paula
 * los pidió como referentes de los presupuestos ese mismo día.
 */
export const CATEGORIAS = {
  normativa: { origen: "externa", nombre: "Normativa", descripcion: "Manuales operativos, decreto, requisitos sectoriales y guías de la ART" },
  listas: { origen: "externa", nombre: "Listas de verificación", descripcion: "Requisitos habilitantes por fase y opción, y listas de chequeo" },
  plantillas: { origen: "externa", nombre: "Plantillas y formatos", descripcion: "Formatos que se diligencian para el expediente" },
  aprobados: { origen: "externa", nombre: "Proyectos aprobados", descripcion: "Proyectos viabilizados que formularon otras firmas o entidades, para contrastar la metodología" },
  observaciones: { origen: "externa", nombre: "Observaciones de evaluadores", descripcion: "Observaciones y solicitudes de subsanación de los ministerios y la ART sobre proyectos evaluados" },
  precios: { origen: "externa", nombre: "Precios de referencia", descripcion: "Listados oficiales de precios unitarios de las gobernaciones y catálogos de acuerdos marco de Colombia Compra" },
  propios: { origen: "propia", nombre: "Proyectos de Aliados Oxi", descripcion: "Proyectos que formuló y completó la firma, para reutilizar su metodología" },
  certificados: { origen: "propia", nombre: "Modelos de certificado", descripcion: "Certificados que se preparan para firma de la entidad territorial" },
  diagnosticos: { origen: "propia", nombre: "Diagnósticos y ejemplos", descripcion: "Encuestas de diagnóstico y expedientes de ejemplo" },
  conceptos: { origen: "propia", nombre: "Conceptos y notas", descripcion: "Conceptos de asesores, como el tributarista, y notas del equipo" },
} as const satisfies Record<CategoriaBiblioteca, { origen: OrigenBiblioteca; nombre: string; descripcion: string }>;

export type { CategoriaBiblioteca };

/** De las que Hugo aprende criterios para una línea de inversión (ver `features/criterios`). */
export const CATEGORIAS_DE_APRENDIZAJE = ["propios", "diagnosticos", "aprobados", "observaciones"] as const satisfies readonly CategoriaBiblioteca[];

/**
 * Las que guardan archivos de un proyecto concreto: llevan BPIN y nombre del
 * proyecto, y la biblioteca las abre en una subcarpeta por proyecto.
 */
export const CATEGORIAS_DE_PROYECTO = ["propios", "aprobados", "observaciones"] as const satisfies readonly CategoriaBiblioteca[];

export function esCategoriaDeProyecto(categoria: CategoriaBiblioteca) {
  return (CATEGORIAS_DE_PROYECTO as readonly CategoriaBiblioteca[]).includes(categoria);
}

/** Las categorías en el orden en que se muestran: primero las externas. */
export const ORDEN_CATEGORIAS = Object.keys(CATEGORIAS) as [CategoriaBiblioteca, ...CategoriaBiblioteca[]];

const DIAGNOSTICOS = new Set(["encuesta-diagnostico-dotacion-ie", "encuesta-diagnostica-tic", "cuadros-diagnostico-educacion"]);

export function categoriaDe(doc: Pick<DocumentoReferencia, "id" | "tipo" | "categoria">): CategoriaBiblioteca {
  if (doc.categoria) return doc.categoria;
  if (doc.id.startsWith("certificado-")) return "certificados";
  if (doc.tipo === "ejemplo" || DIAGNOSTICOS.has(doc.id)) return "diagnosticos";
  if (doc.tipo === "lista") return "listas";
  if (doc.tipo === "normativa") return "normativa";
  return "plantillas";
}

/**
 * En qué entregable del expediente se usa cada archivo. Las claves son ids del
 * índice de la biblioteca; un test verifica que existan.
 */
export const ENTREGABLES_DE: Record<string, DocumentoRequisito[]> = {
  "carta-presentacion-factibilidad": ["carta"],
  "anexo-6-carta-prefactibilidad-fiducia": ["carta"],
  "anexo-19-carta-prefactibilidad-convenio": ["carta"],
  "anexo-22-carta-factibilidad-convenio": ["carta"],
  "plantilla-requerimientos-mga": ["mga"],
  "plantilla-documento-tecnico": ["mga"],
  "plantilla-cronograma": ["mga"],
  "checklist-documentos-mga": ["mga"],
  "ejemplo-documento-tecnico": ["mga"],
  "ejemplo-cronograma": ["mga"],
  "anexo-8-matriz-riesgos": ["riesgos"],
  "plantilla-presupuesto": ["presupuesto"],
  "anexo-13-estructura-costos-fiducia": ["presupuesto"],
  "anexo-23-estructura-costos-convenio": ["presupuesto"],
  "ejemplo-presupuesto": ["presupuesto"],
  "certificado-alcalde": ["certificados"],
  "certificado-gobernador": ["certificados"],
  "certificado-plan-etnodesarrollo": ["certificados"],
  "certificado-precios-unitarios": ["certificados"],
  "certificado-planeacion-departamental": ["certificados"],
  "certificado-planeacion-municipal": ["certificados"],
  "certificado-secretaria-educacion": ["certificados"],
  "anexo-1-requisitos-viabilidad": ["sectoriales"],
  "encuesta-diagnostico-dotacion-ie": ["sectoriales"],
  "encuesta-diagnostica-tic": ["sectoriales"],
  "cuadros-diagnostico-educacion": ["sectoriales"],
};

/** Quién lee cada archivo, con el nombre que se ve en la app. */
export const LECTORES: Record<UsoReferencia, string> = {
  evaluador: "Evaluador",
  formulador: "Formulador",
  chat: "Hugo",
  ideador: "Ideación",
};

const FORMATOS: Record<string, string> = { ".pdf": "PDF", ".xlsx": "Excel", ".docx": "Word", ".txt": "Texto", ".md": "Texto" };

export function formatoDe(archivo: string) {
  const extension = archivo.slice(archivo.lastIndexOf(".")).toLowerCase();
  return { extension, formato: FORMATOS[extension] ?? extension.slice(1).toUpperCase() };
}
