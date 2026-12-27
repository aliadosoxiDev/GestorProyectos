import type { LineaInversion } from "@/db/schema";

/**
 * Qué entidad nacional conceptúa cada línea y con qué programas de la MGA se
 * formula. Una línea puede tener varias: en el Anexo 1 la de cambio climático
 * es del Ministerio de Ambiente (ecosistemas) o de la UNGRD (gestión del
 * riesgo de desastres), y la de educación también la lleva el ICBF (primera
 * infancia) y el Ministerio del Trabajo (SENA).
 */
export type SectorLinea = {
  entidad: string;
  /** Cómo se reconoce en el nombre de un participante, en minúsculas y sin tildes. */
  patron: RegExp;
  /** Comienzos de los códigos de producto del DNP: el sector (24) o el programa (4503). */
  programas: readonly string[];
};

/** "MinAmbiente" o "Ministerio de Ambiente...", pero no "Secretaría de Ambiente". */
const ministerio = (entidad: string, palabra: string, ...programas: string[]): SectorLinea => ({
  entidad,
  patron: new RegExp(`\\bmin(?:isterio [a-z, ]*)?(?:${palabra})`),
  programas,
});

const AMBIENTE = ministerio("Ministerio de Ambiente y Desarrollo Sostenible", "ambiente", "32");
const UNGRD: SectorLinea = {
  entidad: "Unidad Nacional para la Gestión del Riesgo de Desastres (UNGRD)",
  patron: /\bungrd\b|unidad nacional (para|de) la gestion del riesgo/,
  programas: ["4503"],
};
const icbf = (...programas: string[]): SectorLinea => ({
  entidad: "Instituto Colombiano de Bienestar Familiar (ICBF)",
  patron: /\bicbf\b|bienestar familiar/,
  programas,
});

const SECTORES: Record<LineaInversion, readonly SectorLinea[]> = {
  agua_saneamiento: [ministerio("Ministerio de Vivienda, Ciudad y Territorio", "vivienda", "4003")],
  energia: [ministerio("Ministerio de Minas y Energía", "minas|energia", "21")],
  salud: [ministerio("Ministerio de Salud y Protección Social", "salud", "19")],
  educacion: [ministerio("Ministerio de Educación Nacional", "educacion", "22"), icbf("4102"), ministerio("Ministerio del Trabajo", "trabajo", "36")],
  bienes_publicos_rurales: [
    ministerio("Ministerio de Agricultura y Desarrollo Rural", "agricultura", "17"),
    ministerio("Ministerio de Vivienda, Ciudad y Territorio", "vivienda", "40"),
  ],
  cambio_climatico: [AMBIENTE, UNGRD],
  tic: [ministerio("Ministerio de Tecnologías de la Información y las Comunicaciones", "tecnologias|tic\\b", "23")],
  transporte: [ministerio("Ministerio de Transporte", "transporte", "24")],
  cultura: [ministerio("Ministerio de Cultura", "cultura|las culturas", "33")],
  deporte: [ministerio("Ministerio del Deporte", "deporte", "43")],
  seguridad_alimentaria: [icbf("41")],
  negocios_verdes: [AMBIENTE],
  justicia: [ministerio("Ministerio de Justicia y del Derecho", "justicia", "12")],
  turismo: [ministerio("Ministerio de Comercio, Industria y Turismo", "comercio|turismo", "35")],
};

/** Los sectores de una línea. Vacío si la ficha todavía no la tiene. */
export function sectoresDeLinea(linea: LineaInversion | null | undefined): readonly SectorLinea[] {
  return linea ? SECTORES[linea] : [];
}

/** Si un código de producto del DNP es de alguno de esos sectores. */
export const esDeSectores = (codigo: string, sectores: readonly SectorLinea[]) => sectores.some((s) => s.programas.some((p) => codigo.startsWith(p)));
