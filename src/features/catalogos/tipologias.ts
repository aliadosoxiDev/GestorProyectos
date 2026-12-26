import type { LineaInversion } from "@/db/schema";

/**
 * Tipologías del Anexo 1: dentro de una línea de inversión, cada tipología
 * trae sus propios requisitos sectoriales por fase (en educación pública, la
 * dotación TIC no pide lo mismo que la de mobiliario). La tipología del
 * proyecto elige qué comprobaciones sectoriales se le hacen y le dice al
 * evaluador qué parte de la sección leer.
 *
 * Por ahora solo educación pública. Una línea sin tipologías aquí se evalúa
 * con su sección completa, como antes.
 */
export const TIPOLOGIAS = {
  educacion_infraestructura_escolar: {
    linea: "educacion",
    nombre: "Infraestructura escolar",
    descripcion: "Preescolar, básica y media. Obra nueva, ampliación, mejoramiento o reforzamiento de sedes",
  },
  educacion_mobiliario_menaje: {
    linea: "educacion",
    nombre: "Mobiliario escolar y menaje",
    descripcion: "Mobiliario escolar y menaje de cocinas",
  },
  educacion_material_pedagogico: {
    linea: "educacion",
    nombre: "Material pedagógico",
    descripcion: "Material pedagógico, bibliográfico y deportivo, instrumentos musicales y bilingüismo",
  },
  educacion_computo_tic: {
    linea: "educacion",
    nombre: "Equipos de cómputo y TIC",
    descripcion: "Equipos de cómputo y elementos TIC, conectividad escolar y redes de datos internas",
  },
  educacion_superior_infraestructura: {
    linea: "educacion",
    nombre: "Infraestructura de educación superior",
    descripcion: "Obra en instituciones de educación superior públicas",
  },
  educacion_superior_dotacion: {
    linea: "educacion",
    nombre: "Dotación de educación superior",
    descripcion: "Dotación de instituciones de educación superior públicas",
  },
  educacion_juventud_infraestructura: {
    linea: "educacion",
    nombre: "Infraestructura para adolescencia y juventud",
    descripcion: "Obra en Casas Atrapasueños y espacios de adolescencia y juventud del ICBF",
  },
  educacion_juventud_dotacion: {
    linea: "educacion",
    nombre: "Dotación para adolescencia y juventud",
    descripcion: "Dotación de Casas Atrapasueños y espacios de adolescencia y juventud del ICBF",
  },
  educacion_primera_infancia_infraestructura: {
    linea: "educacion",
    nombre: "Infraestructura de primera infancia",
    descripcion: "Obra en centros de desarrollo infantil y otros servicios de primera infancia del ICBF",
  },
  educacion_primera_infancia_dotacion: {
    linea: "educacion",
    nombre: "Dotación de primera infancia",
    descripcion: "Dotación de centros de desarrollo infantil y otros servicios de primera infancia del ICBF",
  },
  educacion_proteccion_infraestructura: {
    linea: "educacion",
    nombre: "Infraestructura de protección",
    descripcion: "Obra en servicios de responsabilidad penal adolescente y restablecimiento de derechos del ICBF",
  },
  educacion_proteccion_dotacion: {
    linea: "educacion",
    nombre: "Dotación de protección",
    descripcion: "Dotación de casas de protección y servicios de restablecimiento de derechos del ICBF",
  },
} as const satisfies Record<string, { linea: LineaInversion; nombre: string; descripcion: string }>;

export type Tipologia = keyof typeof TIPOLOGIAS;

/** Todas las tipologías, en el orden del Anexo 1. */
export const TIPOLOGIAS_IDS = Object.keys(TIPOLOGIAS) as [Tipologia, ...Tipologia[]];

/** Las tipologías de una línea. Vacío si la línea no las distingue todavía. */
export function tipologiasDe(linea: LineaInversion | null | undefined): Tipologia[] {
  return linea ? TIPOLOGIAS_IDS.filter((t) => TIPOLOGIAS[t].linea === linea) : [];
}

/** El id de una tipología escrita por su nombre, como lo devuelve un selector. */
export function tipologiaPorNombre(nombre: string): Tipologia | undefined {
  return TIPOLOGIAS_IDS.find((t) => TIPOLOGIAS[t].nombre === nombre);
}

/** Nombre de una tipología guardada, o null si no hay o ya no existe en el catálogo. */
export function nombreTipologia(tipologia: string | null | undefined): string | null {
  return tipologia && tipologia in TIPOLOGIAS ? TIPOLOGIAS[tipologia as Tipologia].nombre : null;
}

/**
 * Los honorarios de las gobernaciones solo valen como precio de referencia en
 * mobiliario educativo. En los demás proyectos, y mientras no se sepa la
 * tipología, la gerencia y la interventoría se sustentan con cotizaciones.
 */
export function admiteHonorariosDeReferencia(tipologia: string | null | undefined): boolean {
  return tipologia === ("educacion_mobiliario_menaje" satisfies Tipologia);
}
