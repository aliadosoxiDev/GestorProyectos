import type { TipoRiesgo } from "@/db/schema/modelos-mga";

/** Cómo nombra la MGA cada tipo de riesgo, igual que la hoja Riesgos de la plantilla. */
export const NOMBRE_TIPO_RIESGO: Record<TipoRiesgo, string> = {
  administrativo: "Administrativos",
  financiero: "Financieros",
  natural: "Asociados a fenómenos de origen natural",
  operacional: "Operacionales",
  legal: "Legales",
  ambiental: "Ambientales",
  costos: "De costos",
  calendario: "De calendario",
  mercado: "De mercado",
  politico: "Políticos",
  social: "Sociales",
};
