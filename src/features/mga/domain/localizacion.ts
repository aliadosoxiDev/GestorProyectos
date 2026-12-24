import type { FactorLocalizacion } from "@/db/schema/modelos-mga";

/** Cómo nombra la MGA cada factor de localización. */
export const NOMBRE_FACTOR: Record<FactorLocalizacion, string> = {
  administrativos: "Aspectos administrativos y políticos",
  abastecimiento: "Cercanía de fuentes de abastecimiento",
  servicios_publicos: "Disponibilidad de servicios públicos domiciliarios",
  impositiva: "Estructura impositiva y legal",
  genero: "Impacto para la equidad de género",
  orden_publico: "Orden público",
  topografia: "Topografía",
  poblacion: "Cercanía a la población objetivo",
  comunicaciones: "Comunicaciones",
  terrenos: "Costo y disponibilidad de terrenos",
  mano_de_obra: "Disponibilidad y costo de mano de obra",
  ambientales: "Factores ambientales",
  transporte: "Medios y costos de transporte",
  otros: "Otros",
};

/** Los factores en el orden de la hoja Localización de la plantilla de la ART (D13 a D26). */
export const FACTORES_LOCALIZACION = [
  "administrativos",
  "abastecimiento",
  "servicios_publicos",
  "impositiva",
  "genero",
  "orden_publico",
  "topografia",
  "poblacion",
  "comunicaciones",
  "terrenos",
  "mano_de_obra",
  "ambientales",
  "transporte",
  "otros",
] as const satisfies readonly FactorLocalizacion[];

/** Colombia con sus islas, en grados decimales. Fuera de aquí hay un signo, una coma o un orden mal puesto. */
const LATITUD = [-4.3, 13.6] as const;
const LONGITUD = [-82, -66.8] as const;

/** Si unas coordenadas pueden ser de un sitio en Colombia. */
export const enColombia = (latitud: number, longitud: number) =>
  latitud >= LATITUD[0] && latitud <= LATITUD[1] && longitud >= LONGITUD[0] && longitud <= LONGITUD[1];
