import type { LineaInversion } from "@/db/schema";

/**
 * El Anexo 1 (requisitos generales y específicos por línea de inversión) de
 * cada modalidad. Es largo: se guarda partido por línea y cada agente recibe
 * solo la sección de la línea del proyecto. Lo parte la sincronización con la
 * ART al extraer su texto (ver `partirPorLineasDeInversion`).
 */
export const ANEXO_1 = "anexo-1-requisitos-viabilidad";
export const ANEXO_1_OXI_R = "anexo-1-oxi-r-requisitos-viabilidad";
export const ANEXOS_1: readonly string[] = [ANEXO_1, ANEXO_1_OXI_R];

export function esAnexo1(id: string) {
  return ANEXOS_1.includes(id);
}

/**
 * Cómo se reconoce la sección de cada línea por su título. Los dos anexos no
 * numeran igual (OXI-R no tiene cultura ni turismo y agrega vivienda), así que
 * se busca por tema y no por posición.
 */
const TEMA_DE_LINEA: Record<LineaInversion, RegExp> = {
  agua_saneamiento: /agua potable/,
  energia: /energia/,
  salud: /salud/,
  educacion: /educacion/,
  bienes_publicos_rurales: /bienes publicos rurales/,
  cambio_climatico: /cambio climatico|gestion de(l)? riesgo/,
  tic: /tecnologias de (la )?informacion/,
  transporte: /transporte/,
  cultura: /cultural/,
  deporte: /deportiva/,
  seguridad_alimentaria: /seguridad alimentaria/,
  negocios_verdes: /negocios verdes/,
  justicia: /justicia/,
  turismo: /turistica/,
};

const plano = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** La sección de la línea de inversión, o undefined si el anexo no la tiene. */
export function seccionDeLinea<S extends { id: string; titulo: string }>(secciones: readonly S[], linea: LineaInversion): S | undefined {
  // La portada (00) menciona todas las líneas en la tabla de contenido.
  return secciones.find((s) => !s.id.startsWith("00-") && TEMA_DE_LINEA[linea].test(plano(s.titulo)));
}

export type SeccionAnexo = {
  id: string;
  titulo: string;
  /** Primera y última página (las marcas `[Página N]` del texto del PDF). */
  paginas: [number, number];
  texto: string;
};

/** "Agua potable, alcantarillado y saneamiento básico" → "agua-potable-alcantarillado-y-saneamiento-basico". */
export function slugSeccion(texto: string, max = 60): string {
  const limpio = plano(texto)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (limpio.length <= max) return limpio;
  const corte = limpio.lastIndexOf("-", max);
  return limpio.slice(0, corte > 0 ? corte : max);
}

const MARCA_PAGINA = /^\[Página (\d+)\]$/;
/**
 * Título de una línea de inversión en el cuerpo. El extractor separa a veces
 * el número del título con una barra de tabla (`10. | LÍNEA DE...`). En la
 * tabla de contenido lleva `___ página`.
 */
const TITULO_LINEA = /^(\d{1,2})\.\s*(?:\|\s*)?L[ÍI]NEA DE INVERSI[ÓO]N\b/;
const PREFIJO_TITULO = /^(\d{1,2})\.\s*(?:\|\s*)?/;
/** Línea de la tabla de contenido: termina en `___ 12`, `..... 12` o solo en el número de página. */
const ES_TOC = /_{2,}|\.{5,}|\s\d{1,3}$/;
/** Un título sigue en la línea siguiente mientras esta no tenga minúsculas. */
const SIN_MINUSCULAS = /^[^a-záéíóúñü]+$/;

/**
 * Parte el Anexo 1 por línea de inversión. La primera sección es la portada y
 * la tabla de contenido. Cada sección empieza con su marca de página, para
 * que el modelo pueda citarla. Lanza si las líneas no van en orden 1, 2, 3...
 * o si faltan líneas de la tabla de contenido: si una versión nueva del anexo
 * cambia el formato, alguien tiene que mirarla.
 */
export function partirPorLineasDeInversion(texto: string): SeccionAnexo[] {
  const lineas = texto.split("\n");
  const inicios: Array<{ linea: number; numero: number; titulo: string }> = [];
  /** Títulos de la tabla de contenido: vienen limpios, sin el texto que sigue al título en el cuerpo. */
  const enContenido = new Map<number, string>();
  for (const [i, linea] of lineas.entries()) {
    const m = TITULO_LINEA.exec(linea.trim());
    if (!m) continue;
    const partes = [linea.trim()];
    for (let j = i + 1; j < lineas.length; j++) {
      const siguiente = lineas[j].trim();
      if (!SIN_MINUSCULAS.test(siguiente) || MARCA_PAGINA.test(siguiente) || TITULO_LINEA.test(siguiente)) break;
      partes.push(siguiente);
    }
    const titulo = partes.join(" ").replace(/\s+/g, " ");
    // En la tabla de contenido el título termina en `___ página`, a veces en la línea siguiente.
    if (ES_TOC.test(titulo)) {
      enContenido.set(Number(m[1]), titulo.replace(/\s*(?:(?:_{2,}|\.{5,}).*|\d{1,3})$/, ""));
      continue;
    }
    inicios.push({ linea: i, numero: Number(m[1]), titulo });
  }
  if (inicios.length === 0) throw new Error("No se encontró ninguna línea de inversión");
  for (const [i, inicio] of inicios.entries()) {
    if (inicio.numero !== i + 1) {
      throw new Error(`Las líneas de inversión no van en orden: se esperaba la ${i + 1} y llegó "${inicio.titulo}"`);
    }
  }
  const enIndice = Math.max(0, ...enContenido.keys());
  if (enIndice > inicios.length) {
    throw new Error(`La tabla de contenido trae ${enIndice} líneas de inversión y en el cuerpo se encontraron ${inicios.length}`);
  }

  // Página en la que está cada línea del texto.
  const paginaDe: number[] = [];
  let pagina = 1;
  for (const linea of lineas) {
    const m = MARCA_PAGINA.exec(linea.trim());
    if (m) pagina = Number(m[1]);
    paginaDe.push(pagina);
  }

  // Si la línea anterior al título es su marca de página, la sección empieza ahí.
  const desdeDe = (linea: number) => (linea > 0 && MARCA_PAGINA.test(lineas[linea - 1].trim()) ? linea - 1 : linea);
  const cortes = [0, ...inicios.map((x) => desdeDe(x.linea)), lineas.length];
  return cortes.slice(0, -1).map((desde, i) => {
    const hasta = cortes[i + 1];
    let cuerpo = lineas.slice(desde, hasta);
    if (!MARCA_PAGINA.test(cuerpo[0]?.trim() ?? "")) cuerpo = [`[Página ${paginaDe[desde]}]`, ...cuerpo];
    const paginas: [number, number] = [paginaDe[desde], paginaDe[Math.max(desde, hasta - 1)]];
    const textoSeccion = cuerpo.join("\n").trim();
    if (i === 0) return { id: "00-portada-y-contenido", titulo: "Portada y tabla de contenido", paginas, texto: textoSeccion };
    const { numero } = inicios[i - 1];
    const titulo = (enContenido.get(numero) ?? inicios[i - 1].titulo).replace(PREFIJO_TITULO, "$1. ");
    const tema = titulo.replace(/^\d{1,2}\.\s*L[ÍI]NEA DE INVERSI[ÓO]N\s+((EN|DE)\s+)?/i, "");
    return {
      id: `${String(numero).padStart(2, "0")}-${slugSeccion(tema)}`,
      titulo,
      paginas,
      texto: textoSeccion,
    };
  });
}
