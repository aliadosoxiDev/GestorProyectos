/**
 * Las secciones de los criterios de una línea, en el orden en que Hugo las
 * escribe y los agentes las leen. Cada una es un título `##` del markdown.
 */
export const SECCIONES_CRITERIOS = [
  {
    titulo: "Requisitos que la lista de chequeo no pide",
    guia: "Documentos, estudios, permisos o soportes que los proyectos aprobados traen aunque la lista de verificación no los nombre o los nombre de pasada. Por ejemplo, el plan de manejo y la disposición de residuos de obra.",
  },
  {
    titulo: "Presupuesto",
    guia: "Cómo se arma: capítulos o componentes, ítems que no faltan, costos indirectos, gerencia, interventoría, imprevistos y en qué proporción del total suelen ir.",
  },
  {
    titulo: "Cronograma",
    guia: "Etapas típicas, su orden, cuánto duran y qué actividades van en paralelo.",
  },
  {
    titulo: "Errores frecuentes",
    guia: "Lo que hace devolver o subsanar un proyecto de la línea, y cómo lo evitan los aprobados.",
  },
  {
    titulo: "Cómo evalúan los ministerios",
    guia: "Lo que miran los evaluadores del ministerio o la ART al revisar un proyecto de la línea, según sus observaciones: qué piden demostrar, con qué soporte y en qué se fijan primero.",
  },
] as const;
