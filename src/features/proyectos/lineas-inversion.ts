import type { LineaInversion, Modalidad } from "@/db/schema";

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
 * Líneas que admite cada modalidad. La ordinaria usa las 14 del Anexo 1. La
 * de reconstrucción, las del artículo 4 del Decreto 1389 de 2026 que tienen
 * sección en el Anexo 1 ("gestión del riesgo de desastres" cae en la de cambio
 * climático). Falta vivienda VIS y VIP: el Anexo 1 no trae sus requisitos.
 */
export const LINEAS_POR_MODALIDAD: Record<Modalidad, readonly LineaInversion[]> = {
  oxi_tradicional: LINEAS_INVERSION,
  oxi_reconstruccion: [
    "agua_saneamiento",
    "energia",
    "salud",
    "educacion",
    "bienes_publicos_rurales",
    "cambio_climatico",
    "tic",
    "transporte",
    "deporte",
  ],
};

/** La línea cuyo nombre se eligió en una lista, o null. */
export function lineaPorNombre(nombre: string): LineaInversion | null {
  return LINEAS_INVERSION.find((l) => NOMBRES_LINEA_INVERSION[l] === nombre) ?? null;
}
