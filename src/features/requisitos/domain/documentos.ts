import type { DocumentoRequisito } from "@/db/schema";
import type { Catalogo } from "@/features/catalogos/catalogo";

type Plantillas = string[] | ((catalogo: Catalogo) => string[]);

/**
 * Los entregables del expediente, en el orden en que se arma la carpeta. Las
 * plantillas son los formatos de la carpeta de la ART (biblioteca de
 * referencia, `contenido/referencia/fuentes.json`) con que se diligencia cada uno.
 */
export const DOCUMENTOS_REQUISITO: Record<DocumentoRequisito, { nombre: string; plantillas: Plantillas }> = {
  carta: { nombre: "Carta de presentación", plantillas: cartaDePresentacion },
  contribuyente: { nombre: "Documentos del contribuyente", plantillas: [] },
  mga: {
    nombre: "MGA, documento técnico y cronograma",
    plantillas: ["Plantilla de requerimientos MGA", "Plantilla del Documento Técnico", "Plantilla de cronograma"],
  },
  riesgos: {
    nombre: "Matriz de riesgos",
    plantillas: ({ modalidad }) =>
      modalidad === "oxi_reconstruccion"
        ? ["Anexos 7 y 8 del Manual OXI-R"]
        : ["Anexo 8. Matriz de análisis de riesgo"],
  },
  estudios: { nombre: "Estudios y diseños técnicos", plantillas: [] },
  presupuesto: {
    nombre: "Presupuesto y estructura de costos",
    plantillas: ({ modalidad, opcion, fase }) => [
      "Plantilla de presupuesto",
      ...(modalidad === "oxi_tradicional" && fase === "factibilidad"
        ? [opcion === "fiducia" ? "Anexo 13. Modelo de estructura de costos" : "Anexo 23. Modelo de estructura de costos"]
        : []),
    ],
  },
  predio: { nombre: "Certificado del predio", plantillas: [] },
  certificados: {
    nombre: "Certificados de la entidad territorial",
    plantillas: ["Modelos de certificado del alcalde, el gobernador, las secretarías de planeación y los precios unitarios"],
  },
  sectoriales: { nombre: "Soportes sectoriales", plantillas: ["Anexo 1. Requisitos generales y específicos"] },
};

/** Los entregables en el orden de la carpeta. */
export const DOCUMENTOS = Object.keys(DOCUMENTOS_REQUISITO) as [DocumentoRequisito, ...DocumentoRequisito[]];

function cartaDePresentacion({ modalidad, opcion, fase }: Catalogo) {
  if (modalidad === "oxi_reconstruccion") return [fase === "prefactibilidad" ? "Anexo 9 del Manual OXI-R" : "Anexo 10 del Manual OXI-R"];
  if (fase === "prefactibilidad") return [opcion === "fiducia" ? "Anexo 6" : "Anexo 19"];
  return [opcion === "fiducia" ? "Anexo 11" : "Anexo 22"];
}

export function plantillasDe(documento: DocumentoRequisito, catalogo: Catalogo) {
  const { plantillas } = DOCUMENTOS_REQUISITO[documento];
  return typeof plantillas === "function" ? plantillas(catalogo) : plantillas;
}
