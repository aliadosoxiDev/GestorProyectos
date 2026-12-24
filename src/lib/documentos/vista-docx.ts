import "server-only";
import JSZip from "jszip";
import {
  attr,
  booleanoXml,
  buscarPrimero,
  cargarImagenDataUri,
  combinarBordes,
  combinarCelda,
  combinarCorrida,
  combinarMargenes,
  combinarParrafo,
  combinarTabla,
  crearNumerador,
  esElemento,
  extraerEstiloCelda,
  extraerEstiloCorrida,
  extraerEstiloParrafo,
  extraerEstiloTabla,
  hijo,
  hijos,
  leerEstilos,
  leerRelaciones,
  leerTema,
  parsearXml,
  textoPlano,
  type BordeCss,
  type BordesLados,
  type CatalogoEstilos,
  type ElementoXml,
  type EstiloCelda,
  type EstiloCorrida,
  type EstiloParrafo,
  type EstiloTabla,
  type MargenesCeldaDxa,
  type NumeradorDocx,
  type PresupuestoImagenes,
  type RelacionDocx,
} from "./ooxml";

/**
 * Renderizador fiel de documentos Word (.docx) a HTML paginado sin scripts,
 * compatible con la CSP estricta del visor (`default-src 'none'; style-src
 * 'unsafe-inline'; img-src data:`). Conserva tamaño y orientación de página,
 * márgenes, encabezados y pies con logos y numeración (`PAGE` / `NUMPAGES`),
 * recuadros sombreados, tablas con anchos, bordes y celdas combinadas, listas,
 * colores, resaltados, imágenes y notas al pie.
 */

const DXA_A_PX = 1 / 15; // 1440 dxa = 1 in = 96 px
const PT_A_PX = 4 / 3; // 72 pt = 1 in = 96 px
const EMU_A_PX = 1 / 9525; // 914400 EMU = 1 in = 96 px

const MARCA_PAGINA = "\uE001";
const MARCA_TOTAL_PAGINAS = "\uE002";

const dxaPx = (dxa: number) => dxa * DXA_A_PX;
const ptPx = (pt: number) => pt * PT_A_PX;

/** Expresa una medida en unidades escalables `--u` de la hoja para ajustarse sin barra horizontal. */
function u(px: number): string {
  const n = Number(px.toFixed(2));
  return n === 0 ? "0" : `calc(${n} * var(--u))`;
}

export function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function pilaFuenteCss(nombre: string | undefined): string {
  const base = (nombre ?? "Calibri").trim();
  const clave = base.toLowerCase().replace(/\s+/g, "");
  if (clave === "arial") return "Arial, 'Helvetica Neue', Helvetica, sans-serif";
  if (clave === "arialnarrow") return "'Arial Narrow', 'Roboto Condensed', Arial, sans-serif";
  if (clave === "calibri") return "Calibri, Carlito, 'Segoe UI', system-ui, sans-serif";
  if (clave === "calibrilight") return "'Calibri Light', Calibri, 'Segoe UI', system-ui, sans-serif";
  if (clave === "timesnewroman" || clave === "times") return "'Times New Roman', Tinos, Times, Georgia, serif";
  if (clave === "cambria") return "Cambria, Caladea, Georgia, 'Times New Roman', serif";
  if (clave === "georgia") return "Georgia, 'Times New Roman', serif";
  if (clave === "garamond") return "Garamond, Georgia, 'Times New Roman', serif";
  if (clave === "verdana") return "Verdana, Geneva, sans-serif";
  if (clave === "tahoma") return "Tahoma, Geneva, sans-serif";
  if (clave === "trebuchetms") return "'Trebuchet MS', sans-serif";
  if (clave === "segoeui") return "'Segoe UI', system-ui, sans-serif";
  if (clave === "couriernew" || clave === "consolas") return "'Courier New', Consolas, ui-monospace, monospace";
  const seguro = base.replace(/["'\\;<>]/g, "").trim();
  return seguro ? `'${seguro}', system-ui, -apple-system, sans-serif` : "system-ui, -apple-system, sans-serif";
}

function cssBorde(b: BordeCss | undefined): string {
  if (!b || b.estilo === "none" || b.anchoPt <= 0) return "none";
  const px = Math.max(1, Number(ptPx(b.anchoPt).toFixed(2)));
  return `${u(px)} ${b.estilo} ${b.color}`;
}

function preservarEspacios(texto: string): string {
  return escaparHtml(texto)
    .replace(/^ {2,}/, (m) => "\u00A0".repeat(m.length))
    .replace(/ {2,}/g, (m) => ` ${"\u00A0".repeat(m.length - 1)}`);
}

/* -------------------------------------------------------------------------- */
/*                     Desenvoltura de nodos contenedores                     */
/* -------------------------------------------------------------------------- */

/** Desenvuelve etiquetas transparentes de Word (`w:sdt`, `w:ins`, `mc:AlternateContent`) e ignora `w:del`. */
function expandirHijos(contenedor: ElementoXml | undefined): ElementoXml[] {
  if (!contenedor) return [];
  const salida: ElementoXml[] = [];
  for (const nodo of contenedor.hijos) {
    if (!esElemento(nodo)) continue;
    if (nodo.local === "del" || nodo.local === "moveFrom") continue;
    if (nodo.local === "sdt") {
      salida.push(...expandirHijos(hijo(nodo, "sdtContent")));
    } else if (
      nodo.local === "ins" ||
      nodo.local === "moveTo" ||
      nodo.local === "customXml" ||
      nodo.local === "smartTag"
    ) {
      salida.push(...expandirHijos(nodo));
    } else if (nodo.local === "AlternateContent") {
      const choice = hijo(nodo, "Choice");
      const fallback = hijo(nodo, "Fallback");
      const elegida =
        choice && (buscarPrimero(choice, "blip") || buscarPrimero(choice, "txbxContent"))
          ? choice
          : (fallback ?? choice);
      salida.push(...expandirHijos(elegida));
    } else {
      salida.push(nodo);
    }
  }
  return salida;
}

/* -------------------------------------------------------------------------- */
/*                        Contexto de renderizado OOXML                       */
/* -------------------------------------------------------------------------- */

type ContextoParte = {
  zip: JSZip;
  estilos: CatalogoEstilos;
  numerador: NumeradorDocx;
  relaciones: Map<string, RelacionDocx>;
  imagenes: PresupuestoImagenes;
  notasPie: Map<string, ElementoXml[]>;
  notasFinal: Map<string, ElementoXml[]>;
  notasUsadas: { numero: number; bloques: ElementoXml[] }[];
  notasFinalUsadas: { numero: number; bloques: ElementoXml[] }[];
  anchoContenidoDxa: number;
};

type BloqueRenderizado =
  | {
      tipo: "parrafo";
      html: string;
      altoPx: number;
      mantenerConSiguiente: boolean;
      saltoAntes: boolean;
      notasIds: number[];
    }
  | {
      tipo: "tabla";
      colgroupHtml: string;
      estiloTablaCss: string;
      filas: FilaTablaRenderizada[];
      bordesTabla?: BordesLados;
      altoTotalPx: number;
    }
  | {
      tipo: "saltoPagina";
    };

type CeldaTablaRenderizada = {
  colInicio: number;
  colspan: number;
  rowspan: number;
  esEncabezado: boolean;
  htmlInterno: string;
  estiloBaseCss: string;
  bordesPropios?: BordesLados;
  altoEstimadoPx: number;
};

type FilaTablaRenderizada = {
  esEncabezado: boolean;
  celdas: CeldaTablaRenderizada[];
  altoPx: number;
  grupoSpan: number; // índice de la fila final cubierta por algún rowspan que arranca aquí o antes
};

function cssCorrida(est: EstiloCorrida, base: CatalogoEstilos["baseCorrida"]): string {
  const partes: string[] = [];
  const fuente = est.fuente ?? base.fuente;
  if (fuente) partes.push(`font-family:${pilaFuenteCss(fuente)}`);
  const tamPt = est.tamPt ?? base.tamPt;
  partes.push(`font-size:${u(ptPx(tamPt))}`);
  const color = est.color ?? base.color;
  if (color) partes.push(`color:${color}`);
  if (est.negrita) partes.push("font-weight:700");
  else partes.push("font-weight:400");
  if (est.cursiva) partes.push("font-style:italic");

  const decoraciones: string[] = [];
  if (est.subrayado && est.subrayado !== "none") decoraciones.push("underline");
  if (est.tachado) decoraciones.push("line-through");
  if (decoraciones.length > 0) {
    partes.push(`text-decoration-line:${decoraciones.join(" ")}`);
    if (est.subrayado && est.subrayado !== "none" && est.subrayado !== "solid") {
      partes.push(`text-decoration-style:${est.subrayado}`);
    }
  }
  if (est.versalitas) partes.push("font-variant-caps:small-caps");
  if (est.mayusculas) partes.push("text-transform:uppercase");
  const fondo = est.resaltado ?? est.fondo;
  if (fondo) partes.push(`background-color:${fondo};border-radius:2px;padding:0 1px`);
  return partes.join(";");
}

function envolverCorrida(contenidoHtml: string, est: EstiloCorrida, base: CatalogoEstilos["baseCorrida"]): string {
  if (!contenidoHtml) return "";
  const css = cssCorrida(est, base);
  if (est.posicionVertical === "superscript") {
    return `<sup style="${css};font-size:${u(ptPx((est.tamPt ?? base.tamPt) * 0.72))}">${contenidoHtml}</sup>`;
  }
  if (est.posicionVertical === "subscript") {
    return `<sub style="${css};font-size:${u(ptPx((est.tamPt ?? base.tamPt) * 0.72))}">${contenidoHtml}</sub>`;
  }
  return `<span style="${css}">${contenidoHtml}</span>`;
}

function parsearMedidaCssVml(valor: string | undefined): number | null {
  if (!valor) return null;
  const m = /^(-?\d+(?:\.\d+)?)(pt|px|in|cm|mm)?$/i.exec(valor.trim());
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  const unidad = (m[2] ?? "px").toLowerCase();
  if (unidad === "pt") return n * PT_A_PX;
  if (unidad === "in") return n * 96;
  if (unidad === "cm") return n * 37.795;
  if (unidad === "mm") return n * 3.7795;
  return n;
}

async function renderizarDibujo(
  drawing: ElementoXml,
  ctx: ContextoParte,
): Promise<{ html: string; altoPx: number; anchoPx: number } | null> {
  const contenedor = hijo(drawing, "inline") ?? hijo(drawing, "anchor") ?? drawing;
  const extent = hijo(contenedor, "extent") ?? buscarPrimero(contenedor, "ext");
  const cx = Number.parseFloat(attr(extent, "cx") ?? "0");
  const cy = Number.parseFloat(attr(extent, "cy") ?? "0");
  const maxAnchoPx = dxaPx(ctx.anchoContenidoDxa);

  let anchoPx = cx > 0 ? cx * EMU_A_PX : 0;
  let altoPx = cy > 0 ? cy * EMU_A_PX : 0;
  if (anchoPx > maxAnchoPx && anchoPx > 0) {
    const escala = maxAnchoPx / anchoPx;
    anchoPx = maxAnchoPx;
    altoPx *= escala;
  }

  const blip = buscarPrimero(contenedor, "blip");
  const rId = attr(blip, "embed") ?? attr(blip, "link");
  if (rId) {
    const rel = ctx.relaciones.get(rId);
    if (!rel || rel.externa) return null;
    const uri = await cargarImagenDataUri(ctx.zip, rel.destino, ctx.imagenes);
    if (!uri) return null;

    const estiloTam =
      anchoPx > 0 && altoPx > 0
        ? `width:${u(anchoPx)};height:${u(altoPx)};max-width:100%`
        : "max-width:100%;height:auto";
    const descr = escaparHtml(attr(hijo(contenedor, "docPr"), "descr") ?? "");
    return {
      html: `<img alt="${descr}" src="${uri}" style="display:inline-block;vertical-align:middle;object-fit:contain;${estiloTam}" />`,
      altoPx: altoPx > 0 ? altoPx : 120,
      anchoPx: anchoPx > 0 ? anchoPx : 160,
    };
  }

  const txbx = buscarPrimero(contenedor, "txbxContent");
  if (txbx) {
    const bloques = await renderizarSecuenciaBloques(expandirHijos(txbx), ctx);
    const htmlInterno = bloques
      .map((b) => (b.tipo === "parrafo" ? b.html : b.tipo === "tabla" ? htmlDeTablaCompleta(b) : ""))
      .join("");
    if (!htmlInterno.trim()) return null;
    const altoEst = bloques.reduce((s, b) => s + (b.tipo === "parrafo" ? b.altoPx : b.tipo === "tabla" ? b.altoTotalPx : 0), 0);
    const anchoCss = anchoPx > 20 ? `width:${u(anchoPx)};max-width:100%;` : "max-width:100%;";
    return {
      html: `<span class="docx-cuadro" style="display:inline-block;${anchoCss}vertical-align:top;border:${u(1)} solid #cbd5e1;background:#fff;padding:${u(6)} ${u(8)}">${htmlInterno}</span>`,
      altoPx: Math.max(altoPx, altoEst),
      anchoPx: anchoPx || 200,
    };
  }

  return null;
}

async function renderizarPictVml(
  pict: ElementoXml,
  ctx: ContextoParte,
): Promise<{ html: string; altoPx: number; anchoPx: number } | null> {
  const imgData = buscarPrimero(pict, "imagedata");
  const rId = attr(imgData, "id") ?? attr(imgData, "href");
  const shape = pict.hijos.find((h): h is ElementoXml => esElemento(h) && h.local !== "imagedata");
  const styleStr = attr(shape, "style") ?? "";
  let anchoPx = 0;
  let altoPx = 0;
  for (const parte of styleStr.split(";")) {
    const [k, v] = parte.split(":");
    if (!k || !v) continue;
    const kl = k.trim().toLowerCase();
    if (kl === "width") anchoPx = parsearMedidaCssVml(v) ?? 0;
    if (kl === "height") altoPx = parsearMedidaCssVml(v) ?? 0;
  }
  const maxAnchoPx = dxaPx(ctx.anchoContenidoDxa);
  if (anchoPx > maxAnchoPx && anchoPx > 0) {
    const esc = maxAnchoPx / anchoPx;
    anchoPx = maxAnchoPx;
    altoPx *= esc;
  }

  if (rId) {
    const rel = ctx.relaciones.get(rId);
    if (!rel || rel.externa) return null;
    const uri = await cargarImagenDataUri(ctx.zip, rel.destino, ctx.imagenes);
    if (!uri) return null;
    const estiloTam =
      anchoPx > 0 && altoPx > 0
        ? `width:${u(anchoPx)};height:${u(altoPx)};max-width:100%`
        : "max-width:100%;height:auto";
    return {
      html: `<img alt="" src="${uri}" style="display:inline-block;vertical-align:middle;object-fit:contain;${estiloTam}" />`,
      altoPx: altoPx || 100,
      anchoPx: anchoPx || 140,
    };
  }

  const txbx = buscarPrimero(pict, "txbxContent");
  if (txbx) {
    const bloques = await renderizarSecuenciaBloques(expandirHijos(txbx), ctx);
    const htmlInterno = bloques
      .map((b) => (b.tipo === "parrafo" ? b.html : b.tipo === "tabla" ? htmlDeTablaCompleta(b) : ""))
      .join("");
    if (!htmlInterno.trim()) return null;
    const altoEst = bloques.reduce((s, b) => s + (b.tipo === "parrafo" ? b.altoPx : b.tipo === "tabla" ? b.altoTotalPx : 0), 0);
    return {
      html: `<span class="docx-cuadro" style="display:inline-block;max-width:100%;border:${u(1)} solid #cbd5e1;padding:${u(6)} ${u(8)}">${htmlInterno}</span>`,
      altoPx: Math.max(altoPx, altoEst),
      anchoPx: anchoPx || 200,
    };
  }

  return null;
}

const SIMBOLOS_WORD: Record<string, string> = {
  F0B7: "•",
  F0A7: "▪",
  F0D8: "➢",
  F0FC: "✓",
  F0FE: "☑",
  F0A8: "☐",
  F076: "❖",
};

type PiezaEnLinea =
  | { tipo: "html"; html: string; caracteres: number; tamPt: number; negrita: boolean }
  | { tipo: "tab"; est: EstiloCorrida }
  | { tipo: "saltoLinea" }
  | { tipo: "saltoPagina" }
  | { tipo: "imagen"; html: string; altoPx: number; anchoPx: number };

type CampoActivo = {
  instruccion: string;
  fase: "instr" | "resultado";
  estilo: EstiloCorrida;
  piezasResultado: PiezaEnLinea[];
};

function resolverCampo(instruccion: string, estilo: EstiloCorrida, resultado: PiezaEnLinea[], base: CatalogoEstilos["baseCorrida"]): PiezaEnLinea[] {
  const limpia = instruccion.trim();
  if (/\b(?:NUMPAGES|SECTIONPAGES)\b/i.test(limpia)) {
    return [
      {
        tipo: "html",
        html: envolverCorrida(MARCA_TOTAL_PAGINAS, estilo, base),
        caracteres: 2,
        tamPt: estilo.tamPt ?? base.tamPt,
        negrita: Boolean(estilo.negrita),
      },
    ];
  }
  if (/\bPAGE\b/i.test(limpia)) {
    return [
      {
        tipo: "html",
        html: envolverCorrida(MARCA_PAGINA, estilo, base),
        caracteres: 2,
        tamPt: estilo.tamPt ?? base.tamPt,
        negrita: Boolean(estilo.negrita),
      },
    ];
  }
  return resultado;
}

type OpcionesParrafoExtra = {
  parrafoBase?: EstiloParrafo;
  corridaBase?: EstiloCorrida;
  enCelda?: boolean;
  ultimoEnCelda?: boolean;
  anchoDisponibleDxa?: number;
  estiloParrafoAnterior?: string;
};

async function renderizarParrafo(
  p: ElementoXml,
  ctx: ContextoParte,
  extra: OpcionesParrafoExtra = {},
): Promise<{ bloques: BloqueRenderizado[]; styleId?: string }> {
  const pPr = hijo(p, "pPr");
  const styleId = attr(hijo(pPr, "pStyle"), "val");
  const delEstilo = ctx.estilos.resolverEstilo(styleId, "paragraph");

  let estParrafo = combinarParrafo(ctx.estilos.baseParrafo, extra.parrafoBase ?? {});
  if (extra.enCelda && extra.parrafoBase?.despuesDxa === undefined && delEstilo.parrafo.despuesDxa === undefined) {
    // En celdas de tabla Word no añade el espaciado posterior global salvo que el estilo o el párrafo lo pidan.
    estParrafo = { ...estParrafo, despuesDxa: 0 };
  }
  estParrafo = combinarParrafo(estParrafo, delEstilo.parrafo);
  const directoParrafo = extraerEstiloParrafo(pPr, ctx.estilos.tema);
  estParrafo = combinarParrafo(estParrafo, directoParrafo);

  const corridaParrafo = combinarCorrida(extra.corridaBase ?? {}, delEstilo.corrida);
  const corridaMarcaParrafo = combinarCorrida(
    corridaParrafo,
    extraerEstiloCorrida(hijo(pPr, "rPr"), ctx.estilos.tema),
  );

  // Numeración o viñeta automática desde numbering.xml.
  let marcadorLista: { texto: string; corrida: EstiloCorrida } | null = null;
  if (estParrafo.numId) {
    const item = ctx.numerador.siguiente(estParrafo.numId, estParrafo.ilvl ?? 0);
    if (item) {
      estParrafo = combinarParrafo(
        combinarParrafo(ctx.estilos.baseParrafo, item.parrafo),
        combinarParrafo(delEstilo.parrafo, directoParrafo),
      );
      if (item.texto) {
        marcadorLista = {
          texto: item.texto,
          corrida: combinarCorrida(corridaMarcaParrafo, item.corrida),
        };
      }
    }
  }

  const piezas: PiezaEnLinea[] = [];
  const pilaCampos: CampoActivo[] = [];
  const notasIds: number[] = [];

  const emitir = (pieza: PiezaEnLinea) => {
    const tope = pilaCampos.at(-1);
    if (tope) {
      if (tope.fase === "resultado") tope.piezasResultado.push(pieza);
      return;
    }
    piezas.push(pieza);
  };

  const procesarCorrida = async (r: ElementoXml, herenciaCorrida: EstiloCorrida, enlaceHref?: string) => {
    const rPr = hijo(r, "rPr");
    const rStyleId = attr(hijo(rPr, "rStyle"), "val");
    const delEstiloCorrida = rStyleId ? ctx.estilos.resolverEstilo(rStyleId).corrida : {};
    let estCorrida = combinarCorrida(
      combinarCorrida(herenciaCorrida, delEstiloCorrida),
      extraerEstiloCorrida(rPr, ctx.estilos.tema),
    );
    if (enlaceHref && !estCorrida.color) {
      estCorrida = { ...estCorrida, color: `#${ctx.estilos.tema.colores.hlink ?? "0563C1"}`, subrayado: estCorrida.subrayado ?? "solid" };
    }

    const envolverEnlace = (html: string) =>
      enlaceHref ? `<a href="${escaparHtml(enlaceHref)}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:inherit">${html}</a>` : html;

    for (const nodo of expandirHijos(r)) {
      const tope = pilaCampos.at(-1);

      if (nodo.local === "fldChar") {
        const tipo = attr(nodo, "fldCharType")?.toLowerCase();
        if (tipo === "begin") {
          pilaCampos.push({ instruccion: "", fase: "instr", estilo: estCorrida, piezasResultado: [] });
        } else if (tipo === "separate" && tope) {
          tope.fase = "resultado";
        } else if (tipo === "end" && tope) {
          pilaCampos.pop();
          for (const pRes of resolverCampo(tope.instruccion, tope.estilo, tope.piezasResultado, ctx.estilos.baseCorrida)) {
            emitir(pRes);
          }
        }
        continue;
      }

      if (nodo.local === "instrText") {
        if (tope && tope.fase === "instr") tope.instruccion += textoPlano(nodo);
        continue;
      }

      if (tope && tope.fase === "instr") continue;

      if (nodo.local === "t") {
        const crudo = textoPlano(nodo);
        if (!crudo) continue;
        // Separar tabulaciones literales dentro de `<w:t>` (p. ej. `•\t` en viñetas de Hugo).
        const partes = crudo.split("\t");
        for (let idx = 0; idx < partes.length; idx++) {
          const trozo = partes[idx];
          if (trozo) {
            emitir({
              tipo: "html",
              html: envolverEnlace(envolverCorrida(preservarEspacios(trozo), estCorrida, ctx.estilos.baseCorrida)),
              caracteres: trozo.length,
              tamPt: estCorrida.tamPt ?? ctx.estilos.baseCorrida.tamPt,
              negrita: Boolean(estCorrida.negrita),
            });
          }
          if (idx < partes.length - 1) emitir({ tipo: "tab", est: estCorrida });
        }
      } else if (nodo.local === "tab") {
        emitir({ tipo: "tab", est: estCorrida });
      } else if (nodo.local === "br" || nodo.local === "cr") {
        const tipoBr = attr(nodo, "type")?.toLowerCase();
        if (tipoBr === "page" && !extra.enCelda) emitir({ tipo: "saltoPagina" });
        else emitir({ tipo: "saltoLinea" });
      } else if (nodo.local === "lastRenderedPageBreak") {
        // Solo se respeta como salto explícito fuera de tablas cuando ya había contenido antes en el mismo párrafo.
        if (!extra.enCelda && piezas.length > 0) emitir({ tipo: "saltoPagina" });
      } else if (nodo.local === "noBreakHyphen") {
        emitir({
          tipo: "html",
          html: envolverCorrida("&#8209;", estCorrida, ctx.estilos.baseCorrida),
          caracteres: 1,
          tamPt: estCorrida.tamPt ?? ctx.estilos.baseCorrida.tamPt,
          negrita: Boolean(estCorrida.negrita),
        });
      } else if (nodo.local === "softHyphen") {
        emitir({
          tipo: "html",
          html: "&shy;",
          caracteres: 0,
          tamPt: estCorrida.tamPt ?? ctx.estilos.baseCorrida.tamPt,
          negrita: false,
        });
      } else if (nodo.local === "sym") {
        const ch = (attr(nodo, "char") ?? "").toUpperCase();
        const glifo = SIMBOLOS_WORD[ch] ?? "•";
        emitir({
          tipo: "html",
          html: envolverCorrida(escaparHtml(glifo), { ...estCorrida, fuente: undefined }, ctx.estilos.baseCorrida),
          caracteres: 1,
          tamPt: estCorrida.tamPt ?? ctx.estilos.baseCorrida.tamPt,
          negrita: Boolean(estCorrida.negrita),
        });
      } else if (nodo.local === "drawing") {
        const dib = await renderizarDibujo(nodo, ctx);
        if (dib) emitir({ tipo: "imagen", ...dib });
      } else if (nodo.local === "pict") {
        const vml = await renderizarPictVml(nodo, ctx);
        if (vml) emitir({ tipo: "imagen", ...vml });
      } else if (nodo.local === "footnoteReference") {
        const id = attr(nodo, "id");
        if (id && id !== "0" && id !== "-1" && ctx.notasPie.has(id)) {
          const numero = ctx.notasUsadas.length + 1;
          ctx.notasUsadas.push({ numero, bloques: ctx.notasPie.get(id)! });
          notasIds.push(numero);
          emitir({
            tipo: "html",
            html: envolverCorrida(`[${numero}]`, { ...estCorrida, posicionVertical: "superscript" }, ctx.estilos.baseCorrida),
            caracteres: 3,
            tamPt: (estCorrida.tamPt ?? ctx.estilos.baseCorrida.tamPt) * 0.75,
            negrita: false,
          });
        }
      } else if (nodo.local === "endnoteReference") {
        const id = attr(nodo, "id");
        if (id && id !== "0" && id !== "-1" && ctx.notasFinal.has(id)) {
          const numero = ctx.notasFinalUsadas.length + 1;
          ctx.notasFinalUsadas.push({ numero, bloques: ctx.notasFinal.get(id)! });
          emitir({
            tipo: "html",
            html: envolverCorrida(`[${numero}]`, { ...estCorrida, posicionVertical: "superscript" }, ctx.estilos.baseCorrida),
            caracteres: 3,
            tamPt: (estCorrida.tamPt ?? ctx.estilos.baseCorrida.tamPt) * 0.75,
            negrita: false,
          });
        }
      }
    }
  };

  const caminarEnLinea = async (nodos: ElementoXml[], herencia: EstiloCorrida, enlace?: string) => {
    for (const nodo of nodos) {
      if (nodo.local === "pPr") continue;
      if (nodo.local === "r") {
        await procesarCorrida(nodo, herencia, enlace);
      } else if (nodo.local === "hyperlink") {
        const rId = attr(nodo, "id");
        const rel = rId ? ctx.relaciones.get(rId) : undefined;
        const href = rel?.externa && /^(?:https?:|mailto:)/i.test(rel.destino) ? rel.destino : enlace;
        await caminarEnLinea(expandirHijos(nodo), herencia, href);
      } else if (nodo.local === "fldSimple") {
        const instr = attr(nodo, "instr") ?? "";
        if (/\b(?:NUMPAGES|SECTIONPAGES)\b/i.test(instr)) {
          emitir({
            tipo: "html",
            html: envolverCorrida(MARCA_TOTAL_PAGINAS, herencia, ctx.estilos.baseCorrida),
            caracteres: 2,
            tamPt: herencia.tamPt ?? ctx.estilos.baseCorrida.tamPt,
            negrita: Boolean(herencia.negrita),
          });
        } else if (/\bPAGE\b/i.test(instr)) {
          emitir({
            tipo: "html",
            html: envolverCorrida(MARCA_PAGINA, herencia, ctx.estilos.baseCorrida),
            caracteres: 2,
            tamPt: herencia.tamPt ?? ctx.estilos.baseCorrida.tamPt,
            negrita: Boolean(herencia.negrita),
          });
        } else {
          await caminarEnLinea(expandirHijos(nodo), herencia, enlace);
        }
      }
    }
  };

  await caminarEnLinea(expandirHijos(p), corridaParrafo);

  // Cerrar cualquier campo que haya quedado sin `end` en documentos mal formados.
  while (pilaCampos.length > 0) {
    const abierto = pilaCampos.pop()!;
    for (const pRes of resolverCampo(abierto.instruccion, abierto.estilo, abierto.piezasResultado, ctx.estilos.baseCorrida)) {
      piezas.push(pRes);
    }
  }

  // Partir el párrafo si contiene saltos de página internos (`<w:br w:type="page"/>`).
  const tramos: PiezaEnLinea[][] = [[]];
  for (const pz of piezas) {
    if (pz.tipo === "saltoPagina") tramos.push([]);
    else tramos[tramos.length - 1].push(pz);
  }

  const bloquesSalida: BloqueRenderizado[] = [];
  for (let idxTramo = 0; idxTramo < tramos.length; idxTramo++) {
    if (idxTramo > 0) bloquesSalida.push({ tipo: "saltoPagina" });
    const tramo = tramos[idxTramo];
    if (tramos.length > 1 && tramo.length === 0 && idxTramo > 0) continue;

    bloquesSalida.push(
      armarBloqueParrafo(tramo, {
        ctx,
        estParrafo,
        corridaMarcaParrafo,
        marcadorLista: idxTramo === 0 ? marcadorLista : null,
        extra,
        styleId,
        saltoAntes: idxTramo === 0 && Boolean(estParrafo.saltoPaginaAntes),
        notasIds: idxTramo === tramos.length - 1 ? notasIds : [],
      }),
    );
  }

  return { bloques: bloquesSalida, styleId };
}

function armarBloqueParrafo(
  tramo: PiezaEnLinea[],
  {
    ctx,
    estParrafo,
    corridaMarcaParrafo,
    marcadorLista,
    extra,
    styleId,
    saltoAntes,
    notasIds,
  }: {
    ctx: ContextoParte;
    estParrafo: EstiloParrafo;
    corridaMarcaParrafo: EstiloCorrida;
    marcadorLista: { texto: string; corrida: EstiloCorrida } | null;
    extra: OpcionesParrafoExtra;
    styleId: string | undefined;
    saltoAntes: boolean;
    notasIds: number[];
  },
): BloqueRenderizado & { tipo: "parrafo" } {
  const sangriaIzqPx = dxaPx(estParrafo.sangriaIzqDxa ?? 0);
  const sangriaDerPx = dxaPx(estParrafo.sangriaDerDxa ?? 0);
  const colgantePx = dxaPx(estParrafo.colganteDxa ?? 0);
  const primeraPx = dxaPx(estParrafo.primeraLineaDxa ?? 0);

  const contextual = Boolean(estParrafo.espaciadoContextual && styleId && extra.estiloParrafoAnterior === styleId);
  const antesPx = contextual ? 0 : dxaPx(estParrafo.antesDxa ?? 0);
  const despuesPx = dxaPx(estParrafo.despuesDxa ?? 0);

  const cssP: string[] = ["margin-left:0", "margin-right:0", `margin-top:${u(antesPx)}`, `margin-bottom:${u(despuesPx)}`];

  if (estParrafo.alineacion) cssP.push(`text-align:${estParrafo.alineacion}`);

  const factorLinea = estParrafo.interlineado ? Number((estParrafo.interlineado * 1.18).toFixed(3)) : 1.2;
  if (estParrafo.interlineadoExactoDxa) {
    cssP.push(`line-height:${u(dxaPx(estParrafo.interlineadoExactoDxa))}`);
  } else {
    cssP.push(`line-height:${factorLinea}`);
  }

  if (sangriaIzqPx !== 0) cssP.push(`padding-left:${u(sangriaIzqPx)}`);
  if (sangriaDerPx !== 0) cssP.push(`padding-right:${u(sangriaDerPx)}`);
  if (colgantePx > 0) cssP.push(`text-indent:${u(-colgantePx)}`);
  else if (primeraPx > 0) cssP.push(`text-indent:${u(primeraPx)}`);

  if (estParrafo.fondo) {
    cssP.push(`background-color:${estParrafo.fondo}`);
    if (sangriaIzqPx === 0) cssP.push(`padding-left:${u(6)};padding-right:${u(6)}`);
  }

  let extraBordesPx = 0;
  if (estParrafo.bordes) {
    for (const lado of ["top", "right", "bottom", "left"] as const) {
      const b = estParrafo.bordes[lado];
      if (b && b.estilo !== "none") {
        cssP.push(`border-${lado}:${cssBorde(b)}`);
        if (lado === "bottom" || lado === "top") {
          cssP.push(`padding-${lado}:${u(3)}`);
          extraBordesPx += 4;
        }
      }
    }
  }

  // Viñeta o numeración con sangría francesa: el marcador ocupa exactamente `colgantePx` para alinear líneas envueltas.
  const htmlPartes: string[] = [];
  let inicioTramo = 0;
  if (marcadorLista && colgantePx > 0) {
    const htmlMarcador = envolverCorrida(preservarEspacios(marcadorLista.texto), marcadorLista.corrida, ctx.estilos.baseCorrida);
    htmlPartes.push(
      `<span class="docx-marcador" style="display:inline-block;min-width:${u(colgantePx)};text-indent:0;padding-right:${u(4)}">${htmlMarcador}</span>`,
    );
  } else if (marcadorLista) {
    htmlPartes.push(
      envolverCorrida(`${preservarEspacios(marcadorLista.texto)} `, marcadorLista.corrida, ctx.estilos.baseCorrida),
    );
  } else if (colgantePx > 0 && tramo.length >= 2 && tramo[0].tipo === "html" && tramo[1].tipo === "tab" && tramo[0].caracteres <= 14) {
    htmlPartes.push(
      `<span class="docx-marcador" style="display:inline-block;min-width:${u(colgantePx)};text-indent:0;padding-right:${u(3)}">${tramo[0].html}</span>`,
    );
    inicioTramo = 2;
  }

  for (let i = inicioTramo; i < tramo.length; i++) {
    const pz = tramo[i];
    if (pz.tipo === "html" || pz.tipo === "imagen") {
      htmlPartes.push(pz.html);
    } else if (pz.tipo === "saltoLinea") {
      htmlPartes.push("<br/>");
    } else if (pz.tipo === "tab") {
      htmlPartes.push(`<span style="display:inline-block;min-width:${u(24)}">&emsp;</span>`);
    }
  }

  const tamMarcaPt = corridaMarcaParrafo.tamPt ?? ctx.estilos.baseCorrida.tamPt;
  const vacio = htmlPartes.length === 0;
  if (vacio) {
    htmlPartes.push(`<span style="${cssCorrida(corridaMarcaParrafo, ctx.estilos.baseCorrida)}">&nbsp;</span>`);
  }

  // Estimar alto del párrafo para la paginación.
  const anchoTextoPx = Math.max(80, dxaPx(extra.anchoDisponibleDxa ?? ctx.anchoContenidoDxa) - sangriaIzqPx - sangriaDerPx);
  let lineas = 1;
  let tamMaxPt = tamMarcaPt;
  let anchoLineaActualPx = primeraPx > 0 ? primeraPx : 0;
  let altoImagenesPx = 0;

  for (const pz of tramo) {
    if (pz.tipo === "saltoLinea") {
      lineas++;
      anchoLineaActualPx = 0;
    } else if (pz.tipo === "tab") {
      anchoLineaActualPx += 24;
    } else if (pz.tipo === "imagen") {
      altoImagenesPx += pz.altoPx + 4;
    } else if (pz.tipo === "html") {
      if (pz.tamPt > tamMaxPt) tamMaxPt = pz.tamPt;
      const anchoCaracter = ptPx(pz.tamPt) * (pz.negrita ? 0.54 : 0.49);
      anchoLineaActualPx += pz.caracteres * anchoCaracter;
      while (anchoLineaActualPx > anchoTextoPx) {
        lineas++;
        anchoLineaActualPx -= anchoTextoPx;
      }
    }
  }

  const altoLineaPx = estParrafo.interlineadoExactoDxa
    ? dxaPx(estParrafo.interlineadoExactoDxa)
    : ptPx(vacio ? tamMarcaPt : tamMaxPt) * factorLinea;
  const altoPx = antesPx + despuesPx + extraBordesPx + Math.max(lineas * altoLineaPx, altoImagenesPx);

  return {
    tipo: "parrafo",
    html: `<p style="${cssP.join(";")}">${htmlPartes.join("")}</p>`,
    altoPx,
    mantenerConSiguiente: Boolean(estParrafo.mantenerConSiguiente),
    saltoAntes,
    notasIds,
  };
}

/* -------------------------------------------------------------------------- */
/*                                   Tablas                                   */
/* -------------------------------------------------------------------------- */

type BanderasTabla = {
  firstRow: boolean;
  lastRow: boolean;
  firstColumn: boolean;
  lastColumn: boolean;
  noHBand: boolean;
  noVBand: boolean;
};

function leerBanderasTabla(tblLook: ElementoXml | undefined): BanderasTabla {
  if (!tblLook) {
    return { firstRow: true, lastRow: false, firstColumn: true, lastColumn: false, noHBand: false, noVBand: true };
  }
  const bit = (nombre: string, mascara: number) => {
    const explicito = attr(tblLook, nombre);
    if (explicito !== undefined) return explicito === "1" || explicito.toLowerCase() === "true";
    const hex = Number.parseInt(attr(tblLook, "val") ?? "0", 16);
    return Number.isFinite(hex) ? (hex & mascara) !== 0 : false;
  };
  return {
    firstRow: bit("firstRow", 0x0020),
    lastRow: bit("lastRow", 0x0040),
    firstColumn: bit("firstColumn", 0x0080),
    lastColumn: bit("lastColumn", 0x0100),
    noHBand: bit("noHBand", 0x0200),
    noVBand: bit("noVBand", 0x0400),
  };
}

async function renderizarTabla(tbl: ElementoXml, ctx: ContextoParte, anchoContenedorDxa: number): Promise<BloqueRenderizado & { tipo: "tabla" }> {
  const tblPr = hijo(tbl, "tblPr");
  const tblStyleId = attr(hijo(tblPr, "tblStyle"), "val");
  const delEstilo = ctx.estilos.resolverEstilo(tblStyleId, "table");
  const estTabla: EstiloTabla = combinarTabla(
    combinarTabla(ctx.estilos.baseTabla, delEstilo.tabla),
    extraerEstiloTabla(tblPr, ctx.estilos.tema),
  );
  const banderas = leerBanderasTabla(hijo(tblPr, "tblLook"));

  const filasXml = expandirHijos(tbl).filter((n) => n.local === "tr");
  const gridCols = hijos(hijo(tbl, "tblGrid"), "gridCol")
    .map((c) => Number.parseFloat(attr(c, "w") ?? "0"))
    .filter((w) => Number.isFinite(w) && w > 0);

  // Si la tabla no trae `<w:tblGrid>`, inferir columnas de la primera fila.
  let anchosColsDxa = gridCols;
  if (anchosColsDxa.length === 0 && filasXml[0]) {
    const inferidos: number[] = [];
    for (const tc of expandirHijos(filasXml[0]).filter((n) => n.local === "tc")) {
      const tcPr = hijo(tc, "tcPr");
      const span = Math.max(1, Number.parseInt(attr(hijo(tcPr, "gridSpan"), "val") ?? "1", 10) || 1);
      const w = Number.parseFloat(attr(hijo(tcPr, "tcW"), "w") ?? "0");
      const porCol = w > 0 ? w / span : Math.max(1200, anchoContenedorDxa / 4);
      for (let k = 0; k < span; k++) inferidos.push(porCol);
    }
    anchosColsDxa = inferidos;
  }
  const numCols = Math.max(1, anchosColsDxa.length);
  const sumaGridDxa = anchosColsDxa.reduce((s, x) => s + x, 0) || anchoContenedorDxa;

  // Ancho y alineación de la tabla.
  const tblW = hijo(tblPr, "tblW");
  const tipoW = attr(tblW, "type")?.toLowerCase();
  const valorW = Number.parseFloat(attr(tblW, "w") ?? "0");
  let anchoTablaPct = 100;
  let anchoTablaDxa = sumaGridDxa;
  if (tipoW === "pct" && valorW > 0) {
    anchoTablaPct = Math.min(100, valorW / 50);
    anchoTablaDxa = (anchoContenedorDxa * anchoTablaPct) / 100;
  } else if (tipoW === "dxa" && valorW > 0) {
    anchoTablaDxa = Math.min(valorW, anchoContenedorDxa);
    anchoTablaPct = anchoTablaDxa >= anchoContenedorDxa * 0.96 ? 100 : (anchoTablaDxa / anchoContenedorDxa) * 100;
  } else if (gridCols.length > 0 && sumaGridDxa < anchoContenedorDxa * 0.96) {
    anchoTablaPct = Math.min(100, (sumaGridDxa / anchoContenedorDxa) * 100);
    anchoTablaDxa = sumaGridDxa;
  }

  const jcTabla = attr(hijo(tblPr, "jc"), "val")?.toLowerCase();
  const margenTablaCss =
    jcTabla === "center"
      ? "margin-left:auto;margin-right:auto"
      : jcTabla === "right" || jcTabla === "end"
        ? "margin-left:auto;margin-right:0"
        : estTabla.sangriaIzqDxa
          ? `margin-left:${u(dxaPx(estTabla.sangriaIzqDxa))};margin-right:0`
          : "margin-left:0;margin-right:0";

  const layoutFijo = attr(hijo(tblPr, "tblLayout"), "type")?.toLowerCase() === "fixed" || gridCols.length > 0;
  const colgroupHtml =
    anchosColsDxa.length > 0
      ? `<colgroup>${anchosColsDxa.map((w) => `<col style="width:${((w / sumaGridDxa) * 100).toFixed(2)}%" />`).join("")}</colgroup>`
      : "";

  const estiloTablaCss = [
    "border-collapse:collapse",
    `width:${anchoTablaPct.toFixed(2)}%`,
    "max-width:100%",
    layoutFijo ? "table-layout:fixed" : "table-layout:auto",
    "overflow-wrap:break-word",
    margenTablaCss,
  ].join(";");

  // Resolver fusiones verticales (`w:vMerge`) y horizontales (`w:gridSpan`) sobre la cuadrícula real.
  type AnclaVertical = { celda: CeldaTablaRenderizada; filaInicio: number };
  const activasPorCol: (AnclaVertical | null)[] = Array.from({ length: numCols }, () => null);
  const filasRenderizadas: FilaTablaRenderizada[] = [];
  const totalFilas = filasXml.length;

  for (let r = 0; r < totalFilas; r++) {
    const tr = filasXml[r];
    const trPr = hijo(tr, "trPr");
    const esEncabezado = booleanoXml(hijo(trPr, "tblHeader")) === true;
    const altoMinFilaDxa = Number.parseFloat(attr(hijo(trPr, "trHeight"), "val") ?? "0") || 0;
    const celdasXml = expandirHijos(tr).filter((n) => n.local === "tc");
    const celdasFila: CeldaTablaRenderizada[] = [];

    let colCursor = 0;
    let altoMaxCeldasPx = dxaPx(altoMinFilaDxa);

    for (const tc of celdasXml) {
      const tcPr = hijo(tc, "tcPr");
      const colspan = Math.max(1, Number.parseInt(attr(hijo(tcPr, "gridSpan"), "val") ?? "1", 10) || 1);
      const nodoVMerge = hijo(tcPr, "vMerge");
      const valVMerge = attr(nodoVMerge, "val")?.toLowerCase();
      const continuaVertical = Boolean(nodoVMerge && valVMerge !== "restart");
      const iniciaVertical = Boolean(nodoVMerge && valVMerge === "restart");

      if (continuaVertical && activasPorCol[colCursor]) {
        const ancla = activasPorCol[colCursor]!;
        if (colCursor === ancla.celda.colInicio) {
          ancla.celda.rowspan++;
          const estiloContinuacion = extraerEstiloCelda(tcPr, ctx.estilos.tema);
          if (estiloContinuacion.bordes?.bottom) {
            ancla.celda.bordesPropios = combinarBordes(ancla.celda.bordesPropios, {
              bottom: estiloContinuacion.bordes.bottom,
            });
          }
        }
        colCursor += colspan;
        continue;
      }

      // Condiciones del estilo de tabla que aplican a esta celda.
      let estCelda: EstiloCelda = delEstilo.celda;
      let estParrafoCond: EstiloParrafo = delEstilo.parrafo;
      let estCorridaCond: EstiloCorrida = delEstilo.corrida;

      const aplicarCond = (cond: keyof typeof delEstilo.condicionesTabla) => {
        const c = delEstilo.condicionesTabla[cond];
        if (!c) return;
        estCelda = combinarCelda(estCelda, c.celda);
        estParrafoCond = combinarParrafo(estParrafoCond, c.parrafo);
        estCorridaCond = combinarCorrida(estCorridaCond, c.corrida);
      };

      const esPrimeraFila = r === 0 && (banderas.firstRow || esEncabezado);
      const esUltimaFila = r === totalFilas - 1 && banderas.lastRow && totalFilas > 1;
      const esPrimeraCol = colCursor === 0 && banderas.firstColumn;
      const esUltimaCol = colCursor + colspan >= numCols && banderas.lastColumn && numCols > 1;

      if (!banderas.noHBand && !esPrimeraFila && !esUltimaFila) {
        const indiceBanda = banderas.firstRow ? r - 1 : r;
        aplicarCond(indiceBanda % 2 === 0 ? "band1Horz" : "band2Horz");
      }
      if (esPrimeraCol) aplicarCond("firstCol");
      if (esUltimaCol) aplicarCond("lastCol");
      if (esPrimeraFila) aplicarCond("firstRow");
      if (esUltimaFila) aplicarCond("lastRow");
      if (esPrimeraFila && esPrimeraCol) aplicarCond("nwCell");
      if (esPrimeraFila && esUltimaCol) aplicarCond("neCell");
      if (esUltimaFila && esPrimeraCol) aplicarCond("swCell");
      if (esUltimaFila && esUltimaCol) aplicarCond("seCell");

      estCelda = combinarCelda(estCelda, extraerEstiloCelda(tcPr, ctx.estilos.tema));
      const margenes: MargenesCeldaDxa = combinarMargenes(estTabla.margenesCelda, estCelda.margenes) ?? {};
      const padTopPx = dxaPx(margenes.top ?? 0);
      const padRightPx = dxaPx(margenes.right ?? 108);
      const padBottomPx = dxaPx(margenes.bottom ?? 0);
      const padLeftPx = dxaPx(margenes.left ?? 108);

      const anchoCeldaDxa =
        anchosColsDxa.slice(colCursor, colCursor + colspan).reduce((s, x) => s + x, 0) ||
        (anchoTablaDxa * colspan) / numCols;
      const anchoInternoDxa = Math.max(400, anchoCeldaDxa - (margenes.left ?? 108) - (margenes.right ?? 108));

      const hijosCelda = expandirHijos(tc).filter((n) => n.local !== "tcPr");
      const bloquesCelda = await renderizarSecuenciaBloques(hijosCelda, ctx, {
        parrafoBase: estParrafoCond,
        corridaBase: estCorridaCond,
        enCelda: true,
        anchoDisponibleDxa: anchoInternoDxa,
      });

      const htmlInterno = bloquesCelda
        .map((b) => (b.tipo === "parrafo" ? b.html : b.tipo === "tabla" ? htmlDeTablaCompleta(b) : ""))
        .join("");
      const altoInternoPx =
        padTopPx +
        padBottomPx +
        bloquesCelda.reduce((s, b) => s + (b.tipo === "parrafo" ? b.altoPx : b.tipo === "tabla" ? b.altoTotalPx : 0), 0) +
        4;

      const cssTd: string[] = [
        `padding:${u(Math.max(2, padTopPx))} ${u(padRightPx)} ${u(Math.max(2, padBottomPx))} ${u(padLeftPx)}`,
        `vertical-align:${estCelda.alineacionVertical ?? "top"}`,
      ];
      if (estCelda.fondo) cssTd.push(`background-color:${estCelda.fondo}`);
      if (estCelda.direccionTexto === "btLr") {
        cssTd.push("writing-mode:vertical-rl;transform:rotate(180deg)");
      } else if (estCelda.direccionTexto === "tbRl") {
        cssTd.push("writing-mode:vertical-rl");
      }

      const celdaRender: CeldaTablaRenderizada = {
        colInicio: colCursor,
        colspan,
        rowspan: 1,
        esEncabezado,
        htmlInterno,
        estiloBaseCss: cssTd.join(";"),
        bordesPropios: estCelda.bordes,
        altoEstimadoPx: altoInternoPx,
      };
      celdasFila.push(celdaRender);
      if (altoInternoPx > altoMaxCeldasPx) altoMaxCeldasPx = altoInternoPx;

      for (let c = colCursor; c < Math.min(numCols, colCursor + colspan); c++) {
        activasPorCol[c] = iniciaVertical ? { celda: celdaRender, filaInicio: r } : null;
      }
      colCursor += colspan;
    }

    filasRenderizadas.push({
      esEncabezado,
      celdas: celdasFila,
      altoPx: Math.max(18, altoMaxCeldasPx),
      grupoSpan: r,
    });
  }

  // Marcar grupos indivisibles cuando una celda abarca varias filas (`rowspan > 1`).
  for (let r = 0; r < filasRenderizadas.length; r++) {
    let maxFin = filasRenderizadas[r].grupoSpan;
    for (const c of filasRenderizadas[r].celdas) {
      if (c.rowspan > 1) maxFin = Math.max(maxFin, Math.min(filasRenderizadas.length - 1, r + c.rowspan - 1));
    }
    for (let k = r; k <= maxFin; k++) {
      filasRenderizadas[k].grupoSpan = Math.max(filasRenderizadas[k].grupoSpan, maxFin);
    }
  }

  const altoTotalPx = filasRenderizadas.reduce((s, f) => s + f.altoPx, 0);

  return {
    tipo: "tabla",
    colgroupHtml,
    estiloTablaCss,
    filas: filasRenderizadas,
    bordesTabla: estTabla.bordes,
    altoTotalPx,
  };
}

function htmlDeTramoTabla(
  tabla: BloqueRenderizado & { tipo: "tabla" },
  filas: FilaTablaRenderizada[],
): string {
  if (filas.length === 0) return "";
  const numFilas = filas.length;
  const maxCol = Math.max(
    1,
    ...filas.flatMap((f) => f.celdas.map((c) => c.colInicio + c.colspan)),
  );

  const trs = filas
    .map((fila, r) => {
      const tds = fila.celdas
        .map((c) => {
          const rFin = Math.min(numFilas - 1, r + c.rowspan - 1);
          const cFin = c.colInicio + c.colspan - 1;
          const bTop = c.bordesPropios?.top ?? (r === 0 ? tabla.bordesTabla?.top : tabla.bordesTabla?.insideH);
          const bBottom =
            c.bordesPropios?.bottom ?? (rFin === numFilas - 1 ? tabla.bordesTabla?.bottom : tabla.bordesTabla?.insideH);
          const bLeft = c.bordesPropios?.left ?? (c.colInicio === 0 ? tabla.bordesTabla?.left : tabla.bordesTabla?.insideV);
          const bRight =
            c.bordesPropios?.right ?? (cFin >= maxCol - 1 ? tabla.bordesTabla?.right : tabla.bordesTabla?.insideV);

          const bordesCss = [
            `border-top:${cssBorde(bTop)}`,
            `border-right:${cssBorde(bRight)}`,
            `border-bottom:${cssBorde(bBottom)}`,
            `border-left:${cssBorde(bLeft)}`,
          ].join(";");

          const etiqueta = fila.esEncabezado ? "th" : "td";
          const attrs = [
            c.colspan > 1 ? `colspan="${c.colspan}"` : "",
            c.rowspan > 1 ? `rowspan="${Math.min(c.rowspan, numFilas - r)}"` : "",
            `style="${c.estiloBaseCss};${bordesCss};text-align:left"`,
          ]
            .filter(Boolean)
            .join(" ");
          return `<${etiqueta} ${attrs}>${c.htmlInterno}</${etiqueta}>`;
        })
        .join("");
      return `<tr>${tds}</tr>`;
    })
    .join("");

  return `<table style="${tabla.estiloTablaCss}">${tabla.colgroupHtml}<tbody>${trs}</tbody></table>`;
}

function htmlDeTablaCompleta(tabla: BloqueRenderizado & { tipo: "tabla" }): string {
  return htmlDeTramoTabla(tabla, tabla.filas);
}

async function renderizarSecuenciaBloques(
  nodos: ElementoXml[],
  ctx: ContextoParte,
  extra: OpcionesParrafoExtra = {},
): Promise<BloqueRenderizado[]> {
  const salida: BloqueRenderizado[] = [];
  let estiloAnterior: string | undefined;

  for (let i = 0; i < nodos.length; i++) {
    const nodo = nodos[i];
    if (nodo.local === "p") {
      const { bloques, styleId } = await renderizarParrafo(nodo, ctx, {
        ...extra,
        ultimoEnCelda: extra.enCelda && i === nodos.length - 1,
        estiloParrafoAnterior: estiloAnterior,
      });
      salida.push(...bloques);
      estiloAnterior = styleId;
    } else if (nodo.local === "tbl") {
      salida.push(await renderizarTabla(nodo, ctx, extra.anchoDisponibleDxa ?? ctx.anchoContenidoDxa));
      estiloAnterior = undefined;
    }
  }
  return salida;
}

/* -------------------------------------------------------------------------- */
/*                      Secciones, encabezados y paginación                   */
/* -------------------------------------------------------------------------- */

type GeometriaSeccion = {
  anchoDxa: number;
  altoDxa: number;
  topDxa: number;
  rightDxa: number;
  bottomDxa: number;
  leftDxa: number;
  headerDxa: number;
  footerDxa: number;
  primeraDistinta: boolean;
  continua: boolean;
  headers: Partial<Record<"default" | "first" | "even", string>>;
  footers: Partial<Record<"default" | "first" | "even", string>>;
};

const CARTA_DEFECTO: Omit<GeometriaSeccion, "headers" | "footers"> = {
  anchoDxa: 12240,
  altoDxa: 15840,
  topDxa: 1418,
  rightDxa: 1418,
  bottomDxa: 1418,
  leftDxa: 1418,
  headerDxa: 708,
  footerDxa: 708,
  primeraDistinta: false,
  continua: false,
};

function leerSeccionXml(sectPr: ElementoXml | undefined, previa?: GeometriaSeccion): GeometriaSeccion {
  const pgSz = hijo(sectPr, "pgSz");
  let anchoDxa = Number.parseFloat(attr(pgSz, "w") ?? "") || CARTA_DEFECTO.anchoDxa;
  let altoDxa = Number.parseFloat(attr(pgSz, "h") ?? "") || CARTA_DEFECTO.altoDxa;
  if (attr(pgSz, "orient")?.toLowerCase() === "landscape" && anchoDxa < altoDxa) {
    [anchoDxa, altoDxa] = [altoDxa, anchoDxa];
  }
  anchoDxa = Math.min(Math.max(anchoDxa, 6000), 26000);
  altoDxa = Math.min(Math.max(altoDxa, 6000), 26000);

  const pgMar = hijo(sectPr, "pgMar");
  const numMar = (clave: string, respaldo: number) => {
    const n = Number.parseFloat(attr(pgMar, clave) ?? "");
    return Number.isFinite(n) && n >= 0 ? n : respaldo;
  };

  const headers: GeometriaSeccion["headers"] = { ...previa?.headers };
  const footers: GeometriaSeccion["footers"] = { ...previa?.footers };
  for (const hr of hijos(sectPr, "headerReference")) {
    const tipo = (attr(hr, "type") ?? "default") as "default" | "first" | "even";
    const id = attr(hr, "id");
    if (id) headers[tipo] = id;
  }
  for (const fr of hijos(sectPr, "footerReference")) {
    const tipo = (attr(fr, "type") ?? "default") as "default" | "first" | "even";
    const id = attr(fr, "id");
    if (id) footers[tipo] = id;
  }

  return {
    anchoDxa,
    altoDxa,
    topDxa: numMar("top", CARTA_DEFECTO.topDxa),
    rightDxa: numMar("right", CARTA_DEFECTO.rightDxa),
    bottomDxa: numMar("bottom", CARTA_DEFECTO.bottomDxa),
    leftDxa: numMar("left", CARTA_DEFECTO.leftDxa),
    headerDxa: numMar("header", CARTA_DEFECTO.headerDxa),
    footerDxa: numMar("footer", CARTA_DEFECTO.footerDxa),
    primeraDistinta: booleanoXml(hijo(sectPr, "titlePg")) === true,
    continua: attr(hijo(sectPr, "type"), "val")?.toLowerCase() === "continuous",
    headers,
    footers,
  };
}

type ParteFijaRenderizada = {
  html: string;
  altoPx: number;
};

async function renderizarParteFija(
  zip: JSZip,
  rutaParte: string | undefined,
  base: Pick<ContextoParte, "estilos" | "numerador" | "imagenes">,
  anchoContenidoDxa: number,
): Promise<ParteFijaRenderizada | null> {
  if (!rutaParte) return null;
  const archivo = zip.file(rutaParte);
  if (!archivo) return null;
  const raiz = parsearXml(await archivo.async("string"));
  const contenedor = raiz.local === "hdr" || raiz.local === "ftr" ? raiz : (hijo(raiz, "hdr") ?? hijo(raiz, "ftr"));
  if (!contenedor) return null;

  const relaciones = await leerRelaciones(zip, rutaParte);
  const ctx: ContextoParte = {
    zip,
    estilos: base.estilos,
    numerador: base.numerador,
    relaciones,
    imagenes: base.imagenes,
    notasPie: new Map(),
    notasFinal: new Map(),
    notasUsadas: [],
    notasFinalUsadas: [],
    anchoContenidoDxa,
  };

  const hijosContenedor = expandirHijos(contenedor);
  // Quitar párrafos vacíos finales del encabezado para no inflar la distancia al cuerpo más allá de `w:top`.
  while (hijosContenedor.length > 1) {
    const ultimo = hijosContenedor.at(-1)!;
    if (ultimo.local === "p" && !textoPlano(ultimo).trim() && !buscarPrimero(ultimo, "drawing") && !buscarPrimero(ultimo, "pict")) {
      hijosContenedor.pop();
    } else {
      break;
    }
  }

  const bloques = await renderizarSecuenciaBloques(hijosContenedor, ctx);
  const html = bloques
    .map((b) => (b.tipo === "parrafo" ? b.html : b.tipo === "tabla" ? htmlDeTablaCompleta(b) : ""))
    .join("");
  if (!html.trim()) return null;
  const altoPx = bloques.reduce((s, b) => s + (b.tipo === "parrafo" ? b.altoPx : b.tipo === "tabla" ? b.altoTotalPx : 0), 0);
  return { html, altoPx };
}

function leerMapaNotas(xml: string | null, etiquetaNota: "footnote" | "endnote"): Map<string, ElementoXml[]> {
  const mapa = new Map<string, ElementoXml[]>();
  if (!xml) return mapa;
  const raiz = parsearXml(xml);
  const contenedor = hijo(raiz, `${etiquetaNota}s`) ?? raiz;
  for (const n of hijos(contenedor, etiquetaNota)) {
    const id = attr(n, "id");
    const tipo = attr(n, "type")?.toLowerCase();
    if (!id || id === "0" || id === "-1" || tipo === "separator" || tipo === "continuationseparator") continue;
    mapa.set(id, expandirHijos(n));
  }
  return mapa;
}

type PaginaArmada = {
  geometria: GeometriaSeccion;
  encabezado: ParteFijaRenderizada | null;
  pie: ParteFijaRenderizada | null;
  cuerpoHtml: string[];
  notasHtml: string[];
};

function aplicarNumeracionPagina(html: string, pagina: number, total: number): string {
  return html
    .replaceAll(MARCA_PAGINA, String(pagina))
    .replaceAll(MARCA_TOTAL_PAGINAS, String(total));
}

export type OpcionesVistaDocx = {
  titulo?: string;
  soloPrimeraPagina?: boolean;
  anchoMiniaturaPx?: number;
  maxImagenes?: number;
  maxBytesPorImagen?: number;
  maxBytesTotales?: number;
};

async function construirPaginasDocx(bytes: Uint8Array, opciones: OpcionesVistaDocx): Promise<PaginaArmada[]> {
  const zip = await JSZip.loadAsync(bytes);
  const relsRaiz = await leerRelaciones(zip, "");
  let rutaDoc = "word/document.xml";
  for (const r of relsRaiz.values()) {
    if (r.tipo.endsWith("/officeDocument") && !r.externa) {
      rutaDoc = r.destino;
      break;
    }
  }

  const archivoDoc = zip.file(rutaDoc);
  if (!archivoDoc) throw new Error("El archivo .docx no contiene word/document.xml");

  const leerTextoOpcional = async (ruta: string) => {
    const f = zip.file(ruta);
    return f ? f.async("string") : null;
  };

  const [docXml, stylesXml, themeXml, numberingXml, settingsXml, footnotesXml, endnotesXml, relsDoc] = await Promise.all([
    archivoDoc.async("string"),
    leerTextoOpcional("word/styles.xml"),
    leerTextoOpcional("word/theme/theme1.xml"),
    leerTextoOpcional("word/numbering.xml"),
    leerTextoOpcional("word/settings.xml"),
    leerTextoOpcional("word/footnotes.xml"),
    leerTextoOpcional("word/endnotes.xml"),
    leerRelaciones(zip, rutaDoc),
  ]);

  const tema = leerTema(themeXml);
  const estilos = leerEstilos(stylesXml, tema);
  const numerador = crearNumerador(numberingXml, tema);
  const paresImpares = settingsXml
    ? booleanoXml(buscarPrimero(parsearXml(settingsXml), "evenAndOddHeaders")) === true
    : false;

  const presupuestoImagenes: PresupuestoImagenes = {
    maxImagenes: opciones.maxImagenes ?? 64,
    maxBytesPorImagen: opciones.maxBytesPorImagen ?? 8_000_000,
    maxBytesTotales: opciones.maxBytesTotales ?? 24_000_000,
    usadas: 0,
    bytesUsados: 0,
    cache: new Map(),
  };

  const notasPie = leerMapaNotas(footnotesXml, "footnote");
  const notasFinal = leerMapaNotas(endnotesXml, "endnote");

  const raizDoc = parsearXml(docXml);
  const body = hijo(hijo(raizDoc, "document") ?? raizDoc, "body");
  if (!body) throw new Error("Documento Word sin cuerpo");

  // Agrupar los nodos del cuerpo por sección (`w:sectPr` al final o dentro de `w:pPr`).
  const hijosBody = expandirHijos(body);
  const seccionesCrudas: { nodos: ElementoXml[]; sectPr: ElementoXml | undefined }[] = [];
  let acumulados: ElementoXml[] = [];
  for (const nodo of hijosBody) {
    if (nodo.local === "sectPr") {
      seccionesCrudas.push({ nodos: acumulados, sectPr: nodo });
      acumulados = [];
      continue;
    }
    acumulados.push(nodo);
    if (nodo.local === "p") {
      const sectEnParrafo = hijo(hijo(nodo, "pPr"), "sectPr");
      if (sectEnParrafo) {
        seccionesCrudas.push({ nodos: acumulados, sectPr: sectEnParrafo });
        acumulados = [];
      }
    }
  }
  if (acumulados.length > 0 || seccionesCrudas.length === 0) {
    seccionesCrudas.push({ nodos: acumulados, sectPr: undefined });
  }

  const cachePartesFijas = new Map<string, ParteFijaRenderizada | null>();
  const obtenerParteFija = async (rId: string | undefined, anchoContenidoDxa: number) => {
    if (!rId) return null;
    const rel = relsDoc.get(rId);
    if (!rel || rel.externa) return null;
    const clave = `${rel.destino}:${anchoContenidoDxa}`;
    if (!cachePartesFijas.has(clave)) {
      cachePartesFijas.set(
        clave,
        await renderizarParteFija(zip, rel.destino, { estilos, numerador, imagenes: presupuestoImagenes }, anchoContenidoDxa),
      );
    }
    return cachePartesFijas.get(clave) ?? null;
  };

  const paginas: PaginaArmada[] = [];
  const notasUsadas: ContextoParte["notasUsadas"] = [];
  const notasFinalUsadas: ContextoParte["notasFinalUsadas"] = [];
  const htmlNotaPiePorNum = new Map<number, { html: string; altoPx: number }>();

  let geoPrevia: GeometriaSeccion | undefined;

  for (const sec of seccionesCrudas) {
    const geo = leerSeccionXml(sec.sectPr, geoPrevia);
    geoPrevia = geo;
    const anchoContenidoDxa = Math.max(2400, geo.anchoDxa - geo.leftDxa - geo.rightDxa);

    const ctx: ContextoParte = {
      zip,
      estilos,
      numerador,
      relaciones: relsDoc,
      imagenes: presupuestoImagenes,
      notasPie,
      notasFinal,
      notasUsadas,
      notasFinalUsadas,
      anchoContenidoDxa,
    };

    const notasAntes = notasUsadas.length;
    const bloques = await renderizarSecuenciaBloques(sec.nodos, ctx);

    // Renderizar las notas al pie nuevas referenciadas en esta sección.
    for (let k = notasAntes; k < notasUsadas.length; k++) {
      const nota = notasUsadas[k];
      const bloquesNota = await renderizarSecuenciaBloques(nota.bloques, ctx, {
        corridaBase: { tamPt: 8.5 },
        parrafoBase: { antesDxa: 0, despuesDxa: 40 },
      });
      const htmlInterno = bloquesNota
        .map((b) => (b.tipo === "parrafo" ? b.html : b.tipo === "tabla" ? htmlDeTablaCompleta(b) : ""))
        .join("");
      const altoNota = bloquesNota.reduce((s, b) => s + (b.tipo === "parrafo" ? b.altoPx : b.tipo === "tabla" ? b.altoTotalPx : 0), 0);
      htmlNotaPiePorNum.set(nota.numero, {
        html: `<div class="docx-nota-item"><span class="docx-nota-num">[${nota.numero}]</span><div>${htmlInterno}</div></div>`,
        altoPx: Math.max(16, altoNota),
      });
    }

    const elegirEncabezadoPie = async (indiceEnSeccion: number) => {
      const numeroGlobal = paginas.length + 1;
      const tipo: "first" | "even" | "default" =
        indiceEnSeccion === 0 && geo.primeraDistinta
          ? "first"
          : paresImpares && numeroGlobal % 2 === 0
            ? "even"
            : "default";
      const hId = geo.headers[tipo] ?? (tipo !== "first" ? geo.headers.default : undefined);
      const fId = geo.footers[tipo] ?? (tipo !== "first" ? geo.footers.default : undefined);
      const [encabezado, pie] = await Promise.all([
        obtenerParteFija(hId, anchoContenidoDxa),
        obtenerParteFija(fId, anchoContenidoDxa),
      ]);
      return { encabezado, pie };
    };

    let indicePaginaSeccion = 0;
    let paginaActual: PaginaArmada | null = null;
    let altoUsadoPx = 0;
    let altoDisponiblePx = 0;

    const abrirNuevaPagina = async () => {
      const { encabezado, pie } = await elegirEncabezadoPie(indicePaginaSeccion);
      indicePaginaSeccion++;
      const reservaArribaPx = Math.max(dxaPx(geo.topDxa), dxaPx(geo.headerDxa) + (encabezado?.altoPx ?? 0) + 12);
      const reservaAbajoPx = Math.max(dxaPx(geo.bottomDxa), dxaPx(geo.footerDxa) + (pie?.altoPx ?? 0) + 12);
      altoDisponiblePx = Math.max(220, dxaPx(geo.altoDxa) - reservaArribaPx - reservaAbajoPx);
      altoUsadoPx = 0;
      paginaActual = { geometria: geo, encabezado, pie, cuerpoHtml: [], notasHtml: [] };
      paginas.push(paginaActual);
    };

    await abrirNuevaPagina();

    for (let i = 0; i < bloques.length; i++) {
      const b = bloques[i];
      if (b.tipo === "saltoPagina") {
        if (opciones.soloPrimeraPagina) return paginas;
        if (paginaActual!.cuerpoHtml.length > 0) await abrirNuevaPagina();
        continue;
      }

      if (b.tipo === "parrafo") {
        if (b.saltoAntes && paginaActual!.cuerpoHtml.length > 0) {
          if (opciones.soloPrimeraPagina) return paginas;
          await abrirNuevaPagina();
        }

        const notasDeEste = b.notasIds.map((id) => htmlNotaPiePorNum.get(id)).filter((x): x is { html: string; altoPx: number } => Boolean(x));
        const altoNotas = notasDeEste.reduce((s, n) => s + n.altoPx, 0) + (notasDeEste.length > 0 && paginaActual!.notasHtml.length === 0 ? 14 : 0);

        // Si tiene `keepNext`, comprobar que quepa junto con el primer tramo del bloque siguiente.
        let reservaSiguientePx = 0;
        if (b.mantenerConSiguiente && i + 1 < bloques.length) {
          const sig = bloques[i + 1];
          if (sig.tipo === "parrafo") reservaSiguientePx = Math.min(sig.altoPx, 120);
          else if (sig.tipo === "tabla" && sig.filas.length > 0) {
            const f0 = sig.filas[0];
            const f1 = f0.esEncabezado && sig.filas[1] ? sig.filas[1].altoPx : 0;
            reservaSiguientePx = Math.min(f0.altoPx + f1, 160);
          }
        }

        if (
          paginaActual!.cuerpoHtml.length > 0 &&
          altoUsadoPx + b.altoPx + altoNotas + reservaSiguientePx > altoDisponiblePx
        ) {
          if (opciones.soloPrimeraPagina) return paginas;
          await abrirNuevaPagina();
        }

        paginaActual!.cuerpoHtml.push(b.html);
        for (const n of notasDeEste) paginaActual!.notasHtml.push(n.html);
        altoUsadoPx += b.altoPx + altoNotas;
      } else if (b.tipo === "tabla") {
        const filasEncabezado: FilaTablaRenderizada[] = [];
        let inicioDatos = 0;
        while (inicioDatos < b.filas.length && b.filas[inicioDatos].esEncabezado) {
          filasEncabezado.push(b.filas[inicioDatos]);
          inicioDatos++;
        }

        if (b.filas.length === 0) continue;

        // Si toda la tabla cabe en lo que resta de la página, ponerla entera.
        if (altoUsadoPx + b.altoTotalPx <= altoDisponiblePx) {
          paginaActual!.cuerpoHtml.push(htmlDeTablaCompleta(b));
          altoUsadoPx += b.altoTotalPx;
          continue;
        }

        // Partir la tabla por grupos de filas respetando `rowspan` y repitiendo `w:tblHeader`.
        const altoEncabezadoTabla = filasEncabezado.reduce((s, f) => s + f.altoPx, 0);
        let cursor = inicioDatos < b.filas.length ? inicioDatos : 0;
        const sinDatos = inicioDatos >= b.filas.length;

        while (cursor < b.filas.length) {
          const finGrupoPrimero = b.filas[cursor].grupoSpan;
          const altoPrimerGrupo = b.filas.slice(cursor, finGrupoPrimero + 1).reduce((s, f) => s + f.altoPx, 0);
          const necesitaEncabezado = !sinDatos && filasEncabezado.length > 0;
          const minimoParaArrancar = (necesitaEncabezado ? altoEncabezadoTabla : 0) + altoPrimerGrupo;

          if (paginaActual!.cuerpoHtml.length > 0 && altoUsadoPx + minimoParaArrancar > altoDisponiblePx) {
            if (opciones.soloPrimeraPagina) return paginas;
            await abrirNuevaPagina();
          }

          const tramoFilas: FilaTablaRenderizada[] = necesitaEncabezado ? [...filasEncabezado] : [];
          let altoTramo = necesitaEncabezado ? altoEncabezadoTabla : 0;

          while (cursor < b.filas.length) {
            const finGrupo = b.filas[cursor].grupoSpan;
            const grupo = b.filas.slice(cursor, finGrupo + 1);
            const altoGrupo = grupo.reduce((s, f) => s + f.altoPx, 0);

            if (tramoFilas.length > (necesitaEncabezado ? filasEncabezado.length : 0) && altoUsadoPx + altoTramo + altoGrupo > altoDisponiblePx) {
              break;
            }
            tramoFilas.push(...grupo);
            altoTramo += altoGrupo;
            cursor = finGrupo + 1;
          }

          paginaActual!.cuerpoHtml.push(htmlDeTramoTabla(b, tramoFilas));
          altoUsadoPx += altoTramo;

          if (cursor < b.filas.length) {
            if (opciones.soloPrimeraPagina) return paginas;
            await abrirNuevaPagina();
          }
        }
      }
    }

    if (opciones.soloPrimeraPagina && paginas.length > 0) return paginas.slice(0, 1);
  }

  // Notas al final del documento (`endnotes.xml`), si existen.
  if (notasFinalUsadas.length > 0 && paginas.length > 0) {
    const ultima = paginas.at(-1)!;
    const anchoContenidoDxa = Math.max(2400, ultima.geometria.anchoDxa - ultima.geometria.leftDxa - ultima.geometria.rightDxa);
    const ctxFinal: ContextoParte = {
      zip,
      estilos,
      numerador,
      relaciones: relsDoc,
      imagenes: presupuestoImagenes,
      notasPie: new Map(),
      notasFinal: new Map(),
      notasUsadas: [],
      notasFinalUsadas: [],
      anchoContenidoDxa,
    };
    for (const nota of notasFinalUsadas) {
      const bloquesNota = await renderizarSecuenciaBloques(nota.bloques, ctxFinal, {
        corridaBase: { tamPt: 8.5 },
        parrafoBase: { antesDxa: 0, despuesDxa: 40 },
      });
      const htmlInterno = bloquesNota
        .map((b) => (b.tipo === "parrafo" ? b.html : b.tipo === "tabla" ? htmlDeTablaCompleta(b) : ""))
        .join("");
      ultima.notasHtml.push(
        `<div class="docx-nota-item"><span class="docx-nota-num">[${nota.numero}]</span><div>${htmlInterno}</div></div>`,
      );
    }
  }

  return paginas;
}

const ESTILOS_BASE_DOCX = `
  .docx-lienzo, .docx-lienzo * { box-sizing: border-box; }
  .docx-hoja {
    background: #ffffff;
    color: #111827;
    display: flex;
    flex-direction: column;
    position: relative;
    overflow-wrap: break-word;
    word-break: normal;
  }
  .docx-hoja p { margin: 0; }
  .docx-hoja a { color: #0563c1; text-decoration: underline; }
  .docx-hoja img { max-width: 100%; }
  .docx-cuerpo { flex: 1 0 auto; }
  .docx-notas {
    margin-top: auto;
    padding-top: calc(10 * var(--u));
  }
  .docx-notas::before {
    content: "";
    display: block;
    width: 34%;
    border-top: calc(1 * var(--u)) solid #94a3b8;
    margin-bottom: calc(6 * var(--u));
  }
  .docx-nota-item {
    display: flex;
    gap: calc(6 * var(--u));
    align-items: baseline;
    font-size: calc(11 * var(--u));
    color: #334155;
  }
  .docx-nota-num { flex-shrink: 0; font-weight: 600; color: #475569; }
`;

function htmlDeHoja(pagina: PaginaArmada, numero: number, total: number, modo: { miniaturaAnchoPx?: number }): string {
  const g = pagina.geometria;
  const anchoPx = dxaPx(g.anchoDxa);
  const altoPx = dxaPx(g.altoDxa);
  const izqPx = dxaPx(g.leftDxa);
  const derPx = dxaPx(g.rightDxa);
  const topPx = dxaPx(g.topDxa);
  const bottomPx = dxaPx(g.bottomDxa);
  const headerTopPx = Math.min(dxaPx(g.headerDxa), topPx);
  const footerBottomPx = Math.min(dxaPx(g.footerDxa), bottomPx);

  const varU = modo.miniaturaAnchoPx
    ? `calc(${modo.miniaturaAnchoPx}px / ${Number(anchoPx.toFixed(2))})`
    : `min(1px, calc((100vw - 28px) / ${Number(anchoPx.toFixed(2))}))`;

  const htmlEncabezado = pagina.encabezado
    ? `<header class="docx-encabezado" style="padding:${u(headerTopPx)} ${u(derPx)} ${u(8)} ${u(izqPx)};min-height:${u(topPx)}">${aplicarNumeracionPagina(pagina.encabezado.html, numero, total)}</header>`
    : `<div style="height:${u(topPx)};flex-shrink:0"></div>`;

  const htmlNotas =
    pagina.notasHtml.length > 0
      ? `<aside class="docx-notas" style="padding:0 ${u(derPx)} ${u(6)} ${u(izqPx)}">${pagina.notasHtml.join("")}</aside>`
      : "";

  const htmlPie = pagina.pie
    ? `<footer class="docx-pie" style="padding:${u(8)} ${u(derPx)} ${u(footerBottomPx)} ${u(izqPx)};min-height:${u(bottomPx)};display:flex;flex-direction:column;justify-content:flex-end">${aplicarNumeracionPagina(pagina.pie.html, numero, total)}</footer>`
    : `<div style="height:${u(bottomPx)};flex-shrink:0"></div>`;

  const htmlCuerpo = aplicarNumeracionPagina(pagina.cuerpoHtml.join(""), numero, total);

  const sombra = modo.miniaturaAnchoPx
    ? ""
    : "border-radius:2px;box-shadow:0 2px 12px rgba(15,23,42,0.08),0 0 0 1px rgba(15,23,42,0.06);";

  return (
    `<article class="docx-hoja" data-pagina="${numero}" style="--u:${varU};width:${u(anchoPx)};min-height:${u(altoPx)};${sombra}">` +
    htmlEncabezado +
    `<div class="docx-cuerpo" style="padding:0 ${u(derPx)} 0 ${u(izqPx)}">${htmlCuerpo}</div>` +
    htmlNotas +
    htmlPie +
    "</article>"
  );
}

/** Documento HTML completo con lienzo de hojas de papel para el visor en `iframe` o pestaña nueva. */
export async function paginaHtmlDocx(bytes: Uint8Array, { titulo = "Documento" }: { titulo?: string } = {}): Promise<string> {
  const paginas = await construirPaginasDocx(bytes, { titulo });
  const total = Math.max(1, paginas.length);
  const hojas = paginas.map((p, i) => htmlDeHoja(p, i + 1, total, {})).join("");

  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escaparHtml(titulo)}</title>
<style>
  :root { color-scheme: light; }
  html, body {
    margin: 0;
    padding: 0;
    min-height: 100%;
    background: #e9edf3;
    font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .docx-lienzo {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    padding: 20px 14px 32px;
  }
  ${ESTILOS_BASE_DOCX}
  @media print {
    html, body { background: #ffffff; }
    .docx-lienzo { padding: 0; gap: 0; }
    .docx-hoja { --u: 1px !important; box-shadow: none !important; page-break-after: always; }
    .docx-hoja:last-child { page-break-after: auto; }
  }
</style></head><body><main class="docx-lienzo">${hojas}</main></body></html>`;
}

/** Fragmento HTML autónomo con la primera página del Word escalada a `anchoPx` para las miniaturas de `/biblioteca`. */
export async function cuerpoMiniaturaDocx(bytes: Uint8Array, { anchoPx = 720 }: { anchoPx?: number } = {}): Promise<string> {
  const paginas = await construirPaginasDocx(bytes, {
    soloPrimeraPagina: true,
    anchoMiniaturaPx: anchoPx,
    maxImagenes: 5,
    maxBytesPorImagen: 400_000,
    maxBytesTotales: 1_200_000,
  });
  if (paginas.length === 0) return "<div class=\"documento\"></div>";
  const hoja = htmlDeHoja(paginas[0], 1, 1, { miniaturaAnchoPx: anchoPx });
  return `<div class="docx-lienzo"><style>${ESTILOS_BASE_DOCX}</style>${hoja}</div>`;
}
