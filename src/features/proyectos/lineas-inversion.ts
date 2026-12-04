import type { LineaInversion, Modalidad, OpcionVinculacion } from "@/db/schema";

/** Nombre de cada línea de inversión como lo titula el Anexo 1. */
export const NOMBRES_LINEA_INVERSION: Record<LineaInversion, string> = {
  agua_saneamiento: "Agua potable, alcantarillado y saneamiento básico",
  energia: "Energía",
  salud: "Salud pública",
  educacion: "Educación pública",
  bienes_publicos_rurales: "Bienes públicos rurales e infraestructura productiva",
  cambio_climatico: "Adaptación al cambio climático, gestión del riesgo y pago por servicios ambientales",
  tic: "Tecnologías de la información y las comunicaciones",
  transporte: "Infraestructura de transporte",
  cultura: "Infraestructura cultural",
  deporte: "Infraestructura deportiva",
  seguridad_alimentaria: "Seguridad alimentaria y nutrición",
  negocios_verdes: "Negocios verdes",
  justicia: "Infraestructura para el acceso a la justicia",
  turismo: "Infraestructura turística sostenible",
};

/** Las líneas en el orden del Anexo 1. */
export const LINEAS_INVERSION = Object.keys(NOMBRES_LINEA_INVERSION) as [LineaInversion, ...LineaInversion[]];

/**
 * Líneas que admite cada modalidad según la opción de vinculación.
 *
 * - Ordinaria con Fiducia: los seis sectores de los Anexos 7 y 10 (agua
 *   potable, alcantarillado, energía, salud, educación e infraestructura
 *   vial), que caen en cinco líneas del Anexo 1. Vial va en transporte.
 * - Ordinaria con Convenio: las 14 del Anexo 1. Los Anexos 20 y 21 nombran
 *   13 sectores y no traen turismo, que sí tiene sección en el Anexo 1. Se
 *   deja mientras Aliados Oxi confirma.
 * - Reconstrucción, con cualquier opción: las del artículo 4 del Decreto 1389
 *   de 2026 que tienen sección en el Anexo 1 ("gestión del riesgo de
 *   desastres" cae en la de cambio climático). Falta vivienda VIS y VIP: el
 *   Anexo 1 no trae sus requisitos.
 */
const LINEAS_OXI_R: readonly LineaInversion[] = [
  "agua_saneamiento",
  "energia",
  "salud",
  "educacion",
  "bienes_publicos_rurales",
  "cambio_climatico",
  "tic",
  "transporte",
  "deporte",
];

const LINEAS_POR_MODALIDAD: Record<Modalidad, Record<OpcionVinculacion, readonly LineaInversion[]>> = {
  oxi_tradicional: {
    fiducia: ["agua_saneamiento", "energia", "salud", "educacion", "transporte"],
    convenio: LINEAS_INVERSION,
  },
  oxi_reconstruccion: { fiducia: LINEAS_OXI_R, convenio: LINEAS_OXI_R },
};

/** Líneas que se pueden elegir con una modalidad y una opción. */
export function lineasAdmitidas(modalidad: Modalidad, opcion: OpcionVinculacion): readonly LineaInversion[] {
  return LINEAS_POR_MODALIDAD[modalidad][opcion];
}

/** La línea cuyo nombre se eligió en una lista, o null. */
export function lineaPorNombre(nombre: string): LineaInversion | null {
  return LINEAS_INVERSION.find((l) => NOMBRES_LINEA_INVERSION[l] === nombre) ?? null;
}
