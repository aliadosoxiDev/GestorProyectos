import type { EtapaCronograma, OrigenCifra } from "@/db/schema";

/** De dónde sale una cifra, con el nombre que ve el equipo. */
export const ORIGENES: Record<OrigenCifra, string> = {
  expediente: "Del expediente",
  equipo: "Del equipo",
  calculado: "Calculado por Hugo",
  estimado: "Estimado por Hugo, por confirmar",
  alcance: "Del alcance confirmado",
};

export const ORIGENES_CIFRA = Object.keys(ORIGENES) as [OrigenCifra, ...OrigenCifra[]];

/** Secciones de la plantilla de cronograma, en su orden y con su título. */
export const ETAPAS: Record<EtapaCronograma, string> = {
  preparacion: "Preparación",
  gerencia: "Gerencia del proyecto",
  interventoria: "Interventoría del proyecto",
  ejecucion: "Ejecución del proyecto",
  cierre: "Cierre del proyecto",
};

export const ETAPAS_CRONOGRAMA = Object.keys(ETAPAS) as [EtapaCronograma, ...EtapaCronograma[]];
