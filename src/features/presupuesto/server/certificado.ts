import "server-only";
import JSZip from "jszip";
import type { Presupuesto } from "@/db/schema";
import { escribirDocx, parrafosDocx } from "@/lib/documentos/docx";
import { escaparXml } from "@/lib/documentos/xml";
import { pesos } from "@/features/presupuesto/domain/pesos";

/**
 * El certificado de precios unitarios (`CERT PRECIOS UNIT .docx`): la
 * secretaría de planeación certifica que los precios corresponden al promedio
 * de la región. Se llena con el proyecto y el municipio, y lleva la tabla de
 * los precios que se certifican, que es lo que la secretaría revisa antes de
 * firmar. La fecha queda en blanco para el día de la firma.
 */

/** Cómo empiezan los párrafos del modelo que cambian. */
const PARRAFO = { entidad: /^LA SECRETAR/i, certifica: /^Que los precios/i, fecha: /^Dado en/i, firma: /^(ALCALD|GOBERNACI)/i } as const;

/** El número de cada párrafo que cambia, por su texto. */
async function parrafosQueCambian(plantilla: Uint8Array) {
  const lista = await parrafosDocx(plantilla);
  const indices = {} as Record<keyof typeof PARRAFO, number>;
  for (const [clave, patron] of Object.entries(PARRAFO) as [keyof typeof PARRAFO, RegExp][]) {
    const p = lista.find((x) => patron.test(x.texto.trim()));
    if (!p) throw new Error(`El certificado de precios no tiene el párrafo ${clave}`);
    indices[clave] = p.indice;
  }
  return indices;
}

type Lugar = { departamento: string | null; municipios: readonly string[] };

export type PrecioCertificado = { item: string; concepto: string; unidad: string; valor: number };

/** Los precios del presupuesto que tienen valor: los ítems de los componentes y el personal de gerencia e interventoría. */
export function preciosCertificados(presupuesto: Presupuesto): PrecioCertificado[] {
  const precios: PrecioCertificado[] = [];
  presupuesto.componentes.forEach((c, k) =>
    c.partidas.forEach((p, j) => {
      if (p.valorUnitario !== null) precios.push({ item: `${k + 1}.${j + 1}`, concepto: p.concepto, unidad: p.unidad, valor: p.valorUnitario });
    }),
  );
  for (const [nombre, letra, equipo] of [
    ["Gerencia", "G", presupuesto.gerencia],
    ["Interventoría", "I", presupuesto.interventoria],
  ] as const) {
    equipo?.integrantes.forEach((i, n) => {
      if (i.valorMensual !== null) precios.push({ item: `${letra}.${n + 1}`, concepto: `${nombre}. ${i.rol}`, unidad: "Mes", valor: i.valorMensual });
    });
  }
  return precios;
}

/** Quién certifica: la alcaldía del primer municipio o, sin municipio, la gobernación. */
function entidad({ departamento, municipios }: Lugar) {
  const mayus = (t: string) => t.toLocaleUpperCase("es-CO");
  if (municipios[0]) return { territorio: `DEL MUNICIPIO DE ${mayus(municipios[0])}`, firma: `ALCALDÍA DE ${mayus(municipios[0])}`, lugar: municipios[0] };
  if (departamento) return { territorio: `DEL DEPARTAMENTO DE ${mayus(departamento)}`, firma: `GOBERNACIÓN DE ${mayus(departamento)}`, lugar: departamento };
  return { territorio: "DEL MUNICIPIO DE [MUNICIPIO]", firma: "ALCALDÍA DE [MUNICIPIO]", lugar: "[municipio]" };
}

function donde({ departamento, municipios }: Lugar) {
  if (municipios.length === 0) return departamento ? ` en el departamento de ${departamento}` : "";
  const lista = municipios.length === 1 ? `el municipio de ${municipios[0]}` : `los municipios de ${municipios.slice(0, -1).join(", ")} y ${municipios.at(-1)}`;
  return departamento ? ` en ${lista}, ${departamento}` : ` en ${lista}`;
}

/* -------------------------------------------------------------------------- */
/*                                   Tabla                                     */
/* -------------------------------------------------------------------------- */

/** Ancho útil de la página del modelo en veinteavos de punto: carta menos márgenes de 3 cm. */
const ANCHO = 8838;
const COLUMNAS = [900, 4638, 1300, 2000];

function celda(texto: string, ancho: number, { negrilla = false, derecha = false } = {}) {
  const rPr = `<w:rPr><w:rFonts w:ascii="Arial Narrow" w:hAnsi="Arial Narrow" w:cs="Arial"/>${negrilla ? "<w:b/><w:bCs/>" : ""}<w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>`;
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${negrilla ? '<w:shd w:val="clear" w:color="auto" w:fill="D9E2F3"/>' : ""}</w:tcPr>` +
    `<w:p><w:pPr><w:spacing w:before="40" w:after="40"/>${derecha ? '<w:jc w:val="right"/>' : ""}</w:pPr>` +
    `<w:r>${rPr}<w:t xml:space="preserve">${escaparXml(texto)}</w:t></w:r></w:p></w:tc>`
  );
}

function tablaPrecios(precios: PrecioCertificado[]) {
  const borde = (lado: string) => `<w:${lado} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`;
  const fila = (celdas: string) => `<w:tr>${celdas}</w:tr>`;
  const encabezado = fila(
    `<w:trPr><w:tblHeader/></w:trPr>` +
      ["Ítem", "Concepto", "Unidad", "Valor unitario sin IVA"].map((t, i) => celda(t, COLUMNAS[i], { negrilla: true })).join(""),
  );
  const cuerpo = precios
    .map((p) =>
      fila(celda(p.item, COLUMNAS[0]) + celda(p.concepto, COLUMNAS[1]) + celda(p.unidad, COLUMNAS[2]) + celda(pesos(p.valor), COLUMNAS[3], { derecha: true })),
    )
    .join("");
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${ANCHO}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(borde).join("")}</w:tblBorders>` +
    `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
    `<w:tblGrid>${COLUMNAS.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${encabezado}${cuerpo}</w:tbl>`
  );
}

/**
 * El párrafo que certifica, escrito entero: el modelo mezcla negrilla y
 * cursiva en el nombre del proyecto de ejemplo y el texto nuevo heredaría ese
 * formato a medias. Queda con el formato de su primer fragmento y solo el
 * nombre en negrilla, seguido de la tabla.
 */
function reescribirCertifica(xml: string, partes: { antes: string; nombre: string; despues: string }, tabla: string) {
  const donde = xml.indexOf("Que los precios");
  const inicio = donde < 0 ? -1 : Math.max(xml.lastIndexOf("<w:p ", donde), xml.lastIndexOf("<w:p>", donde));
  const fin = donde < 0 ? -1 : xml.indexOf("</w:p>", donde) + "</w:p>".length;
  if (inicio < 0 || fin < "</w:p>".length) throw new Error("El certificado de precios no tiene el párrafo que certifica");
  const parrafo = xml.slice(inicio, fin);
  const apertura = /^<w:p\b[^>]*>/.exec(parrafo)![0];
  const pPr = /<w:pPr>[\s\S]*?<\/w:pPr>/.exec(parrafo)?.[0] ?? "";
  const rPr = /<w:r\b[^>]*>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/.exec(parrafo)?.[1] ?? "<w:rPr></w:rPr>";
  const negrilla = rPr.replace(/<w:b\/>|<w:bCs\/>/g, "").replace("</w:rPr>", "<w:b/><w:bCs/></w:rPr>");
  const run = (formato: string, texto: string) => `<w:r>${formato}<w:t xml:space="preserve">${escaparXml(texto)}</w:t></w:r>`;
  const nuevo = `${apertura}${pPr}${run(rPr, partes.antes)}${run(negrilla, partes.nombre)}${run(rPr, partes.despues)}</w:p>`;
  return xml.slice(0, inicio) + nuevo + tabla + xml.slice(fin);
}

export async function certificadoPreciosUnitarios(
  plantilla: Uint8Array,
  { nombre, lugar, presupuesto, anio }: { nombre: string; lugar: Lugar; presupuesto: Presupuesto; anio: number },
) {
  const quien = entidad(lugar);
  const PARRAFO = await parrafosQueCambian(plantilla);
  const { bytes } = await escribirDocx(plantilla, [
    { parrafo: PARRAFO.entidad, texto: `LA SECRETARÍA DE PLANEACIÓN ${quien.territorio}` },
    { parrafo: PARRAFO.fecha, texto: `Dado en ${quien.lugar} a los ____ días del mes de ____________ de ${anio}.` },
    { parrafo: PARRAFO.firma, texto: quien.firma },
  ]);

  const zip = await JSZip.loadAsync(bytes);
  const documento = await zip.file("word/document.xml")!.async("string");
  const precios = preciosCertificados(presupuesto);
  const tabla = precios.length ? tablaPrecios(precios) : "";
  const partes = {
    antes:
      "Que los precios unitarios de la tabla corresponden al promedio de la región y que son los utilizados para el tipo de " +
      "actividades contempladas en el proyecto de inversión de Obras por Impuestos: ",
    nombre: nombre.toLocaleUpperCase("es-CO"),
    despues: `${donde(lugar)}.`,
  };
  zip.file("word/document.xml", reescribirCertifica(documento, partes, tabla));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
