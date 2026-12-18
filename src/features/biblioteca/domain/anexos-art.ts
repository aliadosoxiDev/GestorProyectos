import type { CategoriaBiblioteca, FaseProyecto, Modalidad, OpcionVinculacion } from "@/db/schema";

export const FUENTE_ART_OXI_R = "art-oxi-r";
export const ORIGEN_ART = "https://www.renovacionterritorio.gov.co";
export const URL_PAGINA_ART_OXI_R = `${ORIGEN_ART}/obras-por-impuestos-para-la-reconstruccion`;

export type EnlaceArtOxiR = {
  /** URL absoluta del archivo en el portal de la ART. */
  url: string;
  /** Título visible del enlace, limpio de HTML y espacios redundantes. */
  titulo: string;
  /** Nombre del archivo extraído de la URL. */
  archivo: string;
  /** Identificador de entidad de Drupal (`data-entity-uuid`), si aparece en el enlace. */
  entidadId: string | null;
  /** True si venía dentro del acordeón de Anexos; false para Resolución o Manual. */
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
};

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
      .replace(/-+$/, "") || "anexo-oxi-r"
  );
}

function nombreArchivoDeUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    const segmento = pathname.split("/").filter(Boolean).at(-1) ?? "documento.pdf";
    return decodeURIComponent(segmento);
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

function extraerAnchors(fragmento: string, esAnexo: boolean): EnlaceArtOxiR[] {
  const resultado: EnlaceArtOxiR[] = [];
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
export function extraerEnlacesArtOxiR(html: string): EnlaceArtOxiR[] {
  const vistos = new Set<string>();
  const enlaces: EnlaceArtOxiR[] = [];

  const agregar = (item: EnlaceArtOxiR) => {
    if (vistos.has(item.url)) return;
    vistos.add(item.url);
    enlaces.push(item);
  };

  // 1. Documentos normativos principales (Resolución conjunta y Manual Operativo OXI-R).
  for (const item of extraerAnchors(html, false)) {
    const norm = normalizarBusqueda(item.titulo);
    const esResolucion = norm.includes("resolucion") && (norm.includes("art") || norm.includes("2969") || norm.includes("oxi"));
    const esManual = norm.includes("manual operativo") && (norm.includes("reconstruccion") || norm.includes("oxi-r") || norm.includes("oxir"));
    if (esResolucion || esManual) agregar(item);
  }

  // 2. Acordeón de Anexos: `<dt>...Anexos...</dt><dd>...</dd>`.
  const acordeonMatch = /<dt[^>]*>[\s\S]*?\bAnexos\b[\s\S]*?<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/i.exec(html);
  if (acordeonMatch) {
    for (const item of extraerAnchors(acordeonMatch[1], true)) {
      agregar(item);
    }
  } else {
    // Respaldo si el CMS cambia la etiqueta del acordeón: tomar los enlaces que empiecen por "Anexo <número>".
    for (const item of extraerAnchors(html, true)) {
      if (/^anexo\s+\d+[a-z]?\b/i.test(normalizarBusqueda(item.titulo))) {
        agregar(item);
      }
    }
  }

  return enlaces;
}

type ReglaAnexo = {
  slug: string;
  categoria: CategoriaBiblioteca;
  descripcion: string;
};

/**
 * Mapeo estable para los anexos conocidos del Manual OXI-R.
 * Los Anexos 5 y 6 conservan el id del repositorio para reemplazar las copias
 * estáticas sin duplicarlos ni romper referencias existentes.
 */
const REGLAS_POR_ANEXO: Record<string, ReglaAnexo> = {
  "1": {
    slug: "anexo-1-oxi-r-requisitos-viabilidad",
    categoria: "normativa",
    descripcion: "Requisitos generales y específicos por sector para la viabilidad de proyectos OXI-R.",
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
  },
  "6": {
    slug: "anexo-6-oxi-r-lista-habilitantes-factibilidad",
    categoria: "listas",
    descripcion: "Lista de verificación de requisitos habilitantes de la ART para proyectos OXI-R en factibilidad.",
  },
  "7": {
    slug: "anexo-7-oxi-r-matriz-riesgos-rubro-contingente",
    categoria: "plantillas",
    descripcion: "Matriz de valoración de riesgos y sustento del rubro contingente para proyectos OXI-R.",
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
  },
  "9": {
    slug: "anexo-9-oxi-r-carta-prefactibilidad",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto OXI-R en prefactibilidad.",
  },
  "10": {
    slug: "anexo-10-oxi-r-carta-factibilidad",
    categoria: "plantillas",
    descripcion: "Formato oficial de carta de presentación de proyecto OXI-R en factibilidad.",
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

function detectarVersion(titulo: string, archivo: string): string | null {
  const fuente = `${titulo} ${archivo}`;
  const match = /\bv(?:ersion|\.)?[-\s_]*(\d+(?:\.\d+)?)\b/i.exec(fuente);
  return match ? match[1] : null;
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
export function clasificarAnexoArtOxiR(enlace: EnlaceArtOxiR): ClasificacionAnexoArt {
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
    };
  }

  const anexoMatch = /^anexo\s+(\d+[a-z]?)\b/i.exec(norm);
  if (anexoMatch) {
    const clave = anexoMatch[1].toLowerCase();
    const regla = REGLAS_POR_ANEXO[clave];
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
  };
}
