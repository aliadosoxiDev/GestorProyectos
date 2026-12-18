import type { CategoriaBiblioteca, FaseProyecto, Modalidad, OpcionVinculacion, UsoReferencia } from "@/db/schema";

export const FUENTE_ART_OXI_R = "art-oxi-r";
export const FUENTE_ART_OXI_TRADICIONAL = "art-oxi-tradicional";
export const FUENTES_ART = [FUENTE_ART_OXI_R, FUENTE_ART_OXI_TRADICIONAL] as const;
export type FuenteArt = (typeof FUENTES_ART)[number];

export const ORIGEN_ART = "https://www.renovacionterritorio.gov.co";
export const URL_PAGINA_ART_OXI_R = `${ORIGEN_ART}/obras-por-impuestos-para-la-reconstruccion`;
export const URL_PAGINA_ART_OXI_TRADICIONAL = `${ORIGEN_ART}/obras-por-impuestos/manual-operativo-obras-por-impuestos`;

export const CONFIG_FUENTES_ART: Record<FuenteArt, { nombre: string; urlPagina: string }> = {
  [FUENTE_ART_OXI_R]: {
    nombre: "OXI Reconstrucción",
    urlPagina: URL_PAGINA_ART_OXI_R,
  },
  [FUENTE_ART_OXI_TRADICIONAL]: {
    nombre: "OXI Tradicional",
    urlPagina: URL_PAGINA_ART_OXI_TRADICIONAL,
  },
};

export type EnlaceArt = {
  /** URL absoluta del archivo en el portal de la ART. */
  url: string;
  /** Título visible del enlace, limpio de HTML y espacios redundantes. */
  titulo: string;
  /** Nombre del archivo extraído de la URL. */
  archivo: string;
  /** Identificador de entidad de Drupal (`data-entity-uuid`), si aparece en el enlace. */
  entidadId: string | null;
  /** True si venía como anexo del manual; false para resolución, actas o manual. */
  esAnexo: boolean;
};

export type ClasificacionAnexoArt = {
  slug: string;
  titulo: string;
  descripcion: string;
  categoria: CategoriaBiblioteca;
  version: string | null;
  modalidades: Modalidad[];
  opciones: OpcionVinculacion[] | null;
  fases: FaseProyecto[] | null;
  /**
   * Quién lo lee al crearlo. Una actualización no lo cambia: si el equipo
   * ajustó quién lo lee, se respeta.
   */
  usos: UsoReferencia[];
};

/** Todos los agentes: el Manual Operativo y el Anexo 1 de cada modalidad. */
const TODOS: UsoReferencia[] = ["evaluador", "formulador", "chat", "ideador"];
/** Las listas de requisitos habilitantes, las matrices de riesgos y las estructuras de costos. */
const EVALUA_Y_FORMULA: UsoReferencia[] = ["evaluador", "formulador", "chat"];
/** Los formatos que diligencia el formulador, como las cartas de presentación. */
const FORMULA: UsoReferencia[] = ["formulador", "chat"];
/** Lo demás lo consulta Hugo cuando se lo preguntan. */
const SOLO_CHAT: UsoReferencia[] = ["chat"];

const EXTENSIONES_VALIDAS = /\.(pdf|xlsx|xls|docx|doc)(?:$|\?)/i;

const ENTIDADES_HTML: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  quot: '"',
  "#039": "'",
  apos: "'",
  lt: "<",
  gt: ">",
  ndash: "-",
  mdash: "-",
};

function decodificarHtml(texto: string): string {
  return texto
    .replace(/&(nbsp|amp|quot|#039|apos|lt|gt|ndash|mdash);/gi, (m, nombre: string) => ENTIDADES_HTML[nombre.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_, codigo: string) => String.fromCharCode(Number(codigo)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
}

function limpiarTexto(texto: string): string {
  return decodificarHtml(texto.replace(/<[^>]+>/g, " "))
    .normalize("NFC")
    .replace(/[—–]/g, "-")
    .replace(/[;·]/g, ",")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizarBusqueda(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function slugSeguro(texto: string): string {
  return (
    normalizarBusqueda(texto)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60)
      .replace(/-+$/, "") || "anexo-art"
  );
}

function nombreArchivoDeUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    const segmento = pathname.split("/").filter(Boolean).at(-1) ?? "documento.pdf";
    return decodeURIComponent(segmento).normalize("NFC");
  } catch {
    return "documento.pdf";
  }
}

function resolverUrl(href: string): string | null {
  try {
    const resuelta = new URL(href.trim(), ORIGEN_ART);
    if (resuelta.protocol !== "https:" && resuelta.protocol !== "http:") return null;
    if (resuelta.origin !== ORIGEN_ART) return null;
    return resuelta.toString();
  } catch {
    return null;
  }
}

function extraerAnchors(fragmento: string, esAnexo: boolean): EnlaceArt[] {
  const resultado: EnlaceArt[] = [];
  const regex = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(fragmento)) !== null) {
    const atributos = match[1];
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(atributos);
    if (!hrefMatch) continue;
    const url = resolverUrl(hrefMatch[1]);
    if (!url || !EXTENSIONES_VALIDAS.test(url)) continue;
    const titulo = limpiarTexto(match[2]);
    if (!titulo) continue;
    const uuidMatch = /\bdata-entity-uuid\s*=\s*["']([^"']+)["']/i.exec(atributos);
    resultado.push({
      url,
      titulo,
      archivo: nombreArchivoDeUrl(url),
      entidadId: uuidMatch?.[1]?.trim() || null,
      esAnexo,
    });
  }
  return resultado;
}

/**
 * Extrae los enlaces de documentos OXI-R de la página oficial de la ART:
 * la Resolución conjunta, el Manual Operativo OXI-R y todos los anexos dentro
 * del acordeón `Anexos`. Ignora enlaces del pie de página o de accesibilidad.
 */
export function extraerEnlacesArtOxiR(html: string): EnlaceArt[] {
  const vistos = new Set<string>();
  const enlaces: EnlaceArt[] = [];

  const agregar = (item: EnlaceArt) => {
    if (vistos.has(item.url)) return;
    vistos.add(item.url);
    enlaces.push(item);
  };

  for (const item of extraerAnchors(html, false)) {
    const norm = normalizarBusqueda(item.titulo);
    const esResolucion = norm.includes("resolucion") && (norm.includes("art") || norm.includes("2969") || norm.includes("oxi"));
    const esManual = norm.includes("manual operativo") && (norm.includes("reconstruccion") || norm.includes("oxi-r") || norm.includes("oxir"));
    if (esResolucion || esManual) agregar(item);
  }

  const acordeonMatch = /<dt[^>]*>[\s\S]*?\bAnexos\b[\s\S]*?<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i.exec(html);
  if (acordeonMatch) {
    for (const item of extraerAnchors(acordeonMatch[1], true)) {
      agregar(item);
    }
  } else {
    for (const item of extraerAnchors(html, true)) {
      if (/^anexo\s+\d+[a-z]?\b/i.test(normalizarBusqueda(item.titulo))) {
        agregar(item);
      }
    }
  }

  return enlaces;
}

/**
 * Extrae los documentos de la página oficial del Manual Operativo de Obras por
 * Impuestos (régimen tradicional): cada ítem aparece como `<Título> - <a ...>Descargar</a>`
 * dentro de párrafos, saltos de línea o ítems de lista.
 */
export function extraerEnlacesArtOxiTradicional(html: string): EnlaceArt[] {
  const vistos = new Set<string>();
  const enlaces: EnlaceArt[] = [];
  const segmentos = html.split(/<\/?(?:p|li|br)\b[^>]*>/i);

  for (const segmento of segmentos) {
    const enlaceMatch = /<a\b([^>]*)>\s*Descargar\s*<\/a>/i.exec(segmento);
    if (!enlaceMatch) continue;
    const atributos = enlaceMatch[1];
    const hrefMatch = /\bhref\s*=\s*["']([^"']+)["']/i.exec(atributos);
    if (!hrefMatch) continue;
    const url = resolverUrl(hrefMatch[1]);
    if (!url || !EXTENSIONES_VALIDAS.test(url) || vistos.has(url)) continue;

    const titulo = limpiarTexto(segmento.slice(0, enlaceMatch.index)).replace(/\s*-\s*$/, "").trim();
    if (!titulo) continue;

    const norm = normalizarBusqueda(titulo);
    const esDocumentoValido =
      /^anexo\s+\d+[a-z]?\b/i.test(norm) ||
      norm.includes("manual operativo") ||
      norm.includes("resolucion") ||
      norm.startsWith("acta ");
    if (!esDocumentoValido) continue;

    const uuidMatch = /\bdata-entity-uuid\s*=\s*["']([^"']+)["']/i.exec(atributos);
    vistos.add(url);
    enlaces.push({
      url,
      titulo,
      archivo: nombreArchivoDeUrl(url),
      entidadId: uuidMatch?.[1]?.trim() || null,
      esAnexo: /^anexo\s+\d+[a-z]?\b/i.test(norm),
    });
  }

  return enlaces;
}

export function extraerEnlacesArt(fuente: FuenteArt, html: string): EnlaceArt[] {
  return fuente === FUENTE_ART_OXI_R ? extraerEnlacesArtOxiR(html) : extraerEnlacesArtOxiTradicional(html);
}

type ReglaAnexo = {
  slug: string;
  categoria: CategoriaBiblioteca;
  descripcion: string;
  /** Sin el campo, solo Hugo. */
  usos?: UsoReferencia[];
};

/**
 * Mapeo estable para los anexos conocidos del Manual OXI-R.
 * Los Anexos 5 y 6 conservan el id del repositorio para reemplazar las copias
 * estáticas sin duplicarlos ni romper referencias existentes.
 */
const REGLAS_OXI_R: Record<string, ReglaAnexo> = {
  "1": {
    slug: "anexo-1-oxi-r-requisitos-viabilidad",
    categoria: "normativa",
    descripcion: "Requisitos generales y específicos por sector para la viabilidad de proyectos OXI-R.",
    usos: TODOS,
  },
  "2": {
    slug: "anexo-2-oxi-r-distribucion-cupo-priorizacion",
    categoria: "normativa",
    descripcion: "Metodología de distribución del cupo y priorización de proyectos OXI-R.",
  },
  "3": {
    slug: "anexo-3-oxi-r-instructivo-piip",
    categoria: "normativa",
    descripcion: "Instructivo operativo de la PIIP para registrar y tramitar proyectos OXI-R.",
  },
  "4": {
    slug: "anexo-4-oxi-r-minuta-convenio",
    categoria: "normativa",
    descripcion: "Minuta oficial de convenio para la ejecución de proyectos OXI-R.",
  },
  "5": {
    slug: "anexo-5-oxi-r-lista-habilitantes-prefactibilidad",
    categoria: "listas",
    descripcion: "Lista de verificación de requisitos habilitantes de la ART para proyectos OXI-R en prefactibilidad.",
    usos: EVALUA_Y_FORMULA,
  },
  "6": {
    slug: "anexo-6-oxi-r-lista-habilitantes-factibilidad",
    categoria: "listas",
    descripcion: "Lista de verificación de requisitos habilitantes de la ART para proyectos OXI-R en factibilidad.",
    usos: EVALUA_Y_FORMULA,
  },
  "7": {
    slug: "anexo-7-oxi-r-matriz-riesgos-rubro-contingente",
    categoria: "plantillas",
    descripcion: "Matriz de valoración de riesgos y sustento del rubro contingente para proyectos OXI-R.",
    usos: EVALUA_Y_FORMULA,
  },
  "7a": {
    slug: "anexo-7a-oxi-r-cartilla-matriz-riesgos",
    categoria: "normativa",
    descripcion: "Cartilla de diligenciamiento de la matriz de riesgos y rubro contingente OXI-R.",
  },
  "8": {
    slug: "anexo-8-oxi-r-matriz-riesgos-desastres",
    categoria: "plantillas",
    descripcion: "Matriz de análisis de riesgos de desastres para proyectos OXI-R.",
    usos: EVALUA_Y_FORMULA,
  },
  "9": {
    slug: "anexo-9-oxi-r-carta-prefactibilidad",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto OXI-R en prefactibilidad.",
    usos: FORMULA,
  },
  "10": {
    slug: "anexo-10-oxi-r-carta-factibilidad",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto OXI-R en factibilidad.",
    usos: FORMULA,
  },
  "11": {
    slug: "anexo-11-oxi-r-solicitud-vinculacion-fiducia",
    categoria: "plantillas",
    descripcion: "Formato de solicitud de vinculación del impuesto en opción Fiducia OXI-R.",
  },
  "12": {
    slug: "anexo-12-oxi-r-manifestacion-interes-juridica",
    categoria: "plantillas",
    descripcion: "Formato de manifestación de interés para persona jurídica en opción Convenio OXI-R.",
  },
  "13": {
    slug: "anexo-13-oxi-r-manifestacion-interes-natural",
    categoria: "plantillas",
    descripcion: "Formato de manifestación de interés para persona natural en opción Convenio OXI-R.",
  },
  "14": {
    slug: "anexo-14-oxi-r-certificacion-junta-directiva",
    categoria: "plantillas",
    descripcion: "Modelo de certificación de Junta Directiva para Fiducia y Convenio OXI-R.",
  },
  "15": {
    slug: "anexo-15-oxi-r-certificacion-revisor-fiscal",
    categoria: "plantillas",
    descripcion: "Modelo de certificación de Revisor Fiscal para proyectos en opción Convenio OXI-R.",
  },
  "16": {
    slug: "anexo-16-oxi-r-propuesta-ajuste-costos",
    categoria: "plantillas",
    descripcion: "Formato de propuesta de ajuste a costos para proyectos OXI-R en Fiducia y Convenio.",
  },
  "17": {
    slug: "anexo-17-oxi-r-manifestacion-periodo-improductivo",
    categoria: "plantillas",
    descripcion: "Formato de manifestación de interés en periodo improductivo para Convenio OXI-R.",
  },
  "18": {
    slug: "anexo-18-oxi-r-instructivo-acompanamiento",
    categoria: "normativa",
    descripcion: "Instructivo para el diligenciamiento del formulario de acompañamiento a proyectos OxI.",
  },
};

/**
 * Mapeo estable para los anexos del Manual Operativo OXI (régimen tradicional).
 * Los que la firma tenía antes de sincronizar conservan su id exacto: de él
 * dependen los formatos automáticos, los entregables y las referencias de Hugo.
 */
const REGLAS_OXI_TRADICIONAL: Record<string, ReglaAnexo> = {
  "1": {
    slug: "anexo-1-requisitos-viabilidad",
    categoria: "normativa",
    descripcion: "Requisitos generales y sectoriales que exige cada ministerio, por línea de inversión.",
    usos: TODOS,
  },
  "2": {
    slug: "anexo-2-oxi-distribucion-cupo-confis",
    categoria: "normativa",
    descripcion: "Metodología de distribución del cupo CONFIS para proyectos de Obras por Impuestos.",
  },
  "3": {
    slug: "anexo-3-oxi-criterios-no-zomac",
    categoria: "normativa",
    descripcion: "Criterios para la gestión de proyectos de Obras por Impuestos en jurisdicciones No ZOMAC.",
  },
  "4": {
    slug: "anexo-4-oxi-minuta-convenio",
    categoria: "normativa",
    descripcion: "Minuta oficial de convenio para la ejecución de proyectos de Obras por Impuestos.",
  },
  "5": {
    slug: "anexo-5-instructivo-piip",
    categoria: "normativa",
    descripcion: "Instructivo operativo de la PIIP para registro, viabilidad, devoluciones y seguimiento en Obras por Impuestos.",
  },
  "6": {
    slug: "anexo-6-carta-prefactibilidad-fiducia",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto en prefactibilidad (Fiducia).",
    usos: FORMULA,
  },
  "7": {
    slug: "anexo-7-lista-habilitantes-prefactibilidad",
    categoria: "listas",
    descripcion: "Lista de verificación de requisitos habilitantes de la ART en prefactibilidad (Fiducia).",
    usos: EVALUA_Y_FORMULA,
  },
  "8": {
    slug: "anexo-8-matriz-riesgos",
    categoria: "plantillas",
    descripcion: "Matriz de análisis de riesgos para proyectos de Obras por Impuestos.",
    usos: EVALUA_Y_FORMULA,
  },
  "9": {
    slug: "anexo-9-oxi-certificacion-revisor-fiscal",
    categoria: "plantillas",
    descripcion: "Modelo de certificación de Revisor Fiscal para proyectos en opción Convenio.",
  },
  "10": {
    slug: "anexo-10-lista-habilitantes-factibilidad",
    categoria: "listas",
    descripcion: "Lista de verificación de requisitos habilitantes de la ART en factibilidad (Fiducia).",
    usos: EVALUA_Y_FORMULA,
  },
  "11": {
    slug: "carta-presentacion-factibilidad",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto en factibilidad (Fiducia).",
    usos: FORMULA,
  },
  "12": {
    slug: "anexo-12-oxi-certificacion-junta-directiva",
    categoria: "plantillas",
    descripcion: "Modelo de certificación de Junta Directiva para proyectos de Obras por Impuestos.",
  },
  "13": {
    slug: "anexo-13-estructura-costos-fiducia",
    categoria: "plantillas",
    descripcion: "Componentes mínimos del costo total del proyecto en opción Fiducia.",
    usos: EVALUA_Y_FORMULA,
  },
  "14": {
    slug: "guia-vinculacion-plataforma",
    categoria: "normativa",
    descripcion: "Guía de presentación de la solicitud de vinculación en la plataforma web de la ART (Fiducia).",
  },
  "15": {
    slug: "anexo-15-oxi-solicitud-vinculacion-individual",
    categoria: "plantillas",
    descripcion: "Formato de solicitud de vinculación del impuesto individual en opción Fiducia.",
  },
  "16": {
    slug: "anexo-16-oxi-solicitud-vinculacion-conjunta",
    categoria: "plantillas",
    descripcion: "Formato de solicitud de vinculación del impuesto conjunta en opción Fiducia.",
  },
  "17": {
    slug: "anexo-17-oxi-propuesta-ajuste-costos-fiducia",
    categoria: "plantillas",
    descripcion: "Formato de propuesta de ajuste a costos para proyectos en opción Fiducia.",
  },
  "18": {
    slug: "anexo-18-oxi-instructivo-acompanamiento",
    categoria: "normativa",
    descripcion: "Instructivo para el diligenciamiento del formulario de acompañamiento a proyectos.",
  },
  "19": {
    slug: "anexo-19-carta-prefactibilidad-convenio",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto en prefactibilidad (Convenio).",
    usos: FORMULA,
  },
  "20": {
    slug: "anexo-20-lista-habilitantes-prefactibilidad-convenio",
    categoria: "listas",
    descripcion: "Lista de verificación de requisitos habilitantes de la ART en prefactibilidad (Convenio).",
    usos: EVALUA_Y_FORMULA,
  },
  "21": {
    slug: "anexo-21-lista-habilitantes-factibilidad-convenio",
    categoria: "listas",
    descripcion: "Lista de verificación de requisitos habilitantes de la ART en factibilidad (Convenio).",
    usos: EVALUA_Y_FORMULA,
  },
  "22": {
    slug: "anexo-22-carta-factibilidad-convenio",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto en factibilidad (Convenio).",
    usos: FORMULA,
  },
  "23": {
    slug: "anexo-23-estructura-costos-convenio",
    categoria: "plantillas",
    descripcion: "Componentes mínimos del costo total del proyecto en opción Convenio.",
    usos: EVALUA_Y_FORMULA,
  },
  "24": {
    slug: "anexo-24-oxi-guia-manifestacion-interes",
    categoria: "normativa",
    descripcion: "Guía de presentación de manifestación de interés para proyectos en opción Convenio.",
  },
  "25": {
    slug: "anexo-25-oxi-manifestacion-interes-juridica",
    categoria: "plantillas",
    descripcion: "Formato de manifestación de interés para persona jurídica en opción Convenio.",
  },
  "26": {
    slug: "anexo-26-oxi-manifestacion-interes-conjunta",
    categoria: "plantillas",
    descripcion: "Formato de manifestación de interés conjunta en opción Convenio.",
  },
  "27": {
    slug: "anexo-27-oxi-manifestacion-interes-natural",
    categoria: "plantillas",
    descripcion: "Formato de manifestación de interés para persona natural en opción Convenio.",
  },
  "28": {
    slug: "anexo-28-oxi-manifestacion-periodo-improductivo",
    categoria: "plantillas",
    descripcion: "Formato de manifestación de interés en periodo improductivo para Convenio.",
  },
  "29": {
    slug: "anexo-29-oxi-propuesta-ajuste-costos-convenio",
    categoria: "plantillas",
    descripcion: "Formato de propuesta de ajuste a costos para proyectos en opción Convenio.",
  },
  "30": {
    slug: "anexo-30-oxi-facultades-competencias-actores",
    categoria: "normativa",
    descripcion: "Principales facultades y competencias de los actores en Obras por Impuestos.",
  },
};

function detectarOpciones(norm: string): OpcionVinculacion[] | null {
  const tieneFiducia = norm.includes("fiducia");
  const tieneConvenio = norm.includes("convenio");
  if (tieneFiducia && !tieneConvenio) return ["fiducia"];
  if (tieneConvenio && !tieneFiducia) return ["convenio"];
  return null;
}

function detectarFases(norm: string): FaseProyecto[] | null {
  const tienePrefactibilidad = norm.includes("prefactibilidad");
  const tieneFactibilidad = /\bfactibilidad\b/.test(norm);
  if (tienePrefactibilidad && !tieneFactibilidad) return ["prefactibilidad"];
  if (tieneFactibilidad && !tienePrefactibilidad) return ["factibilidad"];
  return null;
}

const MESES_CORTOS: Record<string, string> = {
  enero: "ene.",
  febrero: "feb.",
  marzo: "mar.",
  abril: "abr.",
  mayo: "may.",
  junio: "jun.",
  julio: "jul.",
  agosto: "ago.",
  septiembre: "sep.",
  octubre: "oct.",
  noviembre: "nov.",
  diciembre: "dic.",
};

function detectarVersion(titulo: string, archivo: string): string | null {
  const fuente = normalizarBusqueda(`${titulo} ${archivo}`);
  const verMatch = /\b(?:version|vs\.?|v\.?)[-\s_]*(\d+(?:\.\d+)?)\b/i.exec(fuente);
  const fechaMatch = /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(20\d{2})\b/i.exec(fuente);
  if (verMatch && fechaMatch) {
    return `${verMatch[1]}, ${MESES_CORTOS[fechaMatch[1]]} ${fechaMatch[2]}`;
  }
  if (verMatch) return verMatch[1];
  if (fechaMatch) return `${MESES_CORTOS[fechaMatch[1]]} ${fechaMatch[2]}`;
  return null;
}

function inferirCategoria(norm: string): CategoriaBiblioteca {
  if (norm.includes("lista") && norm.includes("verificacion")) return "listas";
  if (norm.includes("formato") || norm.includes("modelo") || norm.includes("matriz") || norm.includes("plantilla")) {
    return "plantillas";
  }
  return "normativa";
}

/**
 * Clasifica determinísticamente un enlace de la página OXI-R de la ART:
 * asigna slug estable, categoría, alcance y descripción sin gastar tokens de IA.
 */
export function clasificarAnexoArtOxiR(enlace: EnlaceArt): ClasificacionAnexoArt {
  const norm = normalizarBusqueda(enlace.titulo);
  const opciones = detectarOpciones(norm);
  const fases = detectarFases(norm);
  const version = detectarVersion(enlace.titulo, enlace.archivo);

  if (norm.includes("manual operativo") && (norm.includes("reconstruccion") || norm.includes("oxi-r") || norm.includes("oxir"))) {
    return {
      slug: "manual-operativo-oxi-r",
      titulo: enlace.titulo,
      descripcion: "Elegibilidad territorial, opciones Fiducia y Convenio, etapas, requisitos habilitantes, viabilidad y vinculación en OXI-R.",
      categoria: "normativa",
      version,
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: null,
      usos: TODOS,
    };
  }

  if (norm.includes("resolucion")) {
    return {
      slug: "resolucion-conjunta-oxi-r",
      titulo: enlace.titulo,
      descripcion: "Resolución conjunta de la ART y el DNP que adopta el Manual Operativo y los anexos de OXI-R.",
      categoria: "normativa",
      version,
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: null,
      usos: SOLO_CHAT,
    };
  }

  const anexoMatch = /^anexo\s+(\d+[a-z]?)\b/i.exec(norm);
  if (anexoMatch) {
    const clave = anexoMatch[1].toLowerCase();
    const regla = REGLAS_OXI_R[clave];
    if (regla) {
      return {
        slug: regla.slug,
        titulo: enlace.titulo,
        descripcion: regla.descripcion,
        categoria: regla.categoria,
        version,
        modalidades: ["oxi_reconstruccion"],
        opciones,
        fases,
        usos: regla.usos ?? SOLO_CHAT,
      };
    }
    return {
      slug: slugSeguro(`anexo-${clave}-oxi-r-${enlace.titulo.slice(anexoMatch[0].length)}`),
      titulo: enlace.titulo,
      descripcion: `Anexo ${clave.toUpperCase()} publicado por la ART para Obras por Impuestos para la Reconstrucción.`,
      categoria: inferirCategoria(norm),
      version,
      modalidades: ["oxi_reconstruccion"],
      opciones,
      fases,
      usos: SOLO_CHAT,
    };
  }

  return {
    slug: slugSeguro(`art-oxi-r-${enlace.titulo}`),
    titulo: enlace.titulo,
    descripcion: "Documento oficial publicado por la ART para Obras por Impuestos para la Reconstrucción.",
    categoria: inferirCategoria(norm),
    version,
    modalidades: ["oxi_reconstruccion"],
    opciones,
    fases,
    usos: SOLO_CHAT,
  };
}

/**
 * Clasifica determinísticamente un enlace de la página del Manual Operativo de
 * Obras por Impuestos (régimen tradicional).
 */
export function clasificarAnexoArtOxiTradicional(enlace: EnlaceArt): ClasificacionAnexoArt {
  const norm = normalizarBusqueda(enlace.titulo);
  const opciones = detectarOpciones(norm);
  const fases = detectarFases(norm);
  const version = detectarVersion(enlace.titulo, enlace.archivo);

  if (norm.includes("manual operativo") && !norm.startsWith("acta ") && !norm.includes("resolucion")) {
    return {
      slug: "manual-operativo-oxi",
      titulo: enlace.titulo,
      descripcion:
        "Manual del régimen ordinario: opciones Fiducia y Convenio, etapas, presentación en prefactibilidad y factibilidad, requisitos habilitantes, viabilidad, vinculación del impuesto y ejecución.",
      categoria: "normativa",
      version,
      modalidades: ["oxi_tradicional"],
      opciones: null,
      fases: null,
      usos: TODOS,
    };
  }

  if (norm.includes("resolucion")) {
    const numMatch = /resolucion\s+(?:no\.?\s*)?(\d+)\s+de\s+(\d{4})/i.exec(norm);
    return {
      slug: numMatch ? `resolucion-${numMatch[1]}-${numMatch[2]}-oxi` : slugSeguro(`resolucion-oxi-${enlace.titulo}`),
      titulo: enlace.titulo,
      descripcion: "Resolución que adopta el Manual Operativo de Obras por Impuestos.",
      categoria: "normativa",
      version,
      modalidades: ["oxi_tradicional"],
      opciones: null,
      fases: null,
      usos: SOLO_CHAT,
    };
  }

  const actaMatch = /^acta\s+(?:no\.?\s*)?(\d+)\s+de\s+(\d{4})/i.exec(norm);
  if (actaMatch) {
    return {
      slug: `acta-${actaMatch[1]}-${actaMatch[2]}-manual-oxi`,
      titulo: enlace.titulo,
      descripcion: "Acta de actualización del Manual Operativo de Obras por Impuestos ART y DNP.",
      categoria: "normativa",
      version,
      modalidades: ["oxi_tradicional"],
      opciones: null,
      fases: null,
      usos: SOLO_CHAT,
    };
  }

  const anexoMatch = /^anexo\s+(\d+[a-z]?)\b/i.exec(norm);
  if (anexoMatch) {
    const clave = anexoMatch[1].toLowerCase();
    const regla = REGLAS_OXI_TRADICIONAL[clave];
    if (regla) {
      return {
        slug: regla.slug,
        titulo: enlace.titulo,
        descripcion: regla.descripcion,
        categoria: regla.categoria,
        version,
        modalidades: ["oxi_tradicional"],
        opciones,
        fases,
        usos: regla.usos ?? SOLO_CHAT,
      };
    }
    return {
      slug: slugSeguro(`anexo-${clave}-oxi-${enlace.titulo.slice(anexoMatch[0].length)}`),
      titulo: enlace.titulo,
      descripcion: `Anexo ${clave.toUpperCase()} publicado por la ART para Obras por Impuestos.`,
      categoria: inferirCategoria(norm),
      version,
      modalidades: ["oxi_tradicional"],
      opciones,
      fases,
      usos: SOLO_CHAT,
    };
  }

  return {
    slug: slugSeguro(`art-oxi-${enlace.titulo}`),
    titulo: enlace.titulo,
    descripcion: "Documento oficial publicado por la ART para Obras por Impuestos.",
    categoria: inferirCategoria(norm),
    version,
    modalidades: ["oxi_tradicional"],
    opciones,
    fases,
    usos: SOLO_CHAT,
  };
}

export function clasificarAnexoArt(fuente: FuenteArt, enlace: EnlaceArt): ClasificacionAnexoArt {
  return fuente === FUENTE_ART_OXI_R ? clasificarAnexoArtOxiR(enlace) : clasificarAnexoArtOxiTradicional(enlace);
}
