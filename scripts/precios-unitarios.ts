import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { getDocumentProxy } from "unpdf";

/**
 * Convierte los análisis de precios unitarios (APU) que publican las
 * gobernaciones en `contenido/precios-unitarios/<departamento>.json`, que
 * consulta el presupuestador con `consultar_precios_unitarios`.
 *
 * Los portales piden un captcha para descargar, así que los PDF se bajan a mano
 * desde la página de cada gobernación y el script los lee de una carpeta.
 * Cuando salga otra versión, actualiza su entrada en LISTADOS y vuelve a correrlo.
 *
 * Uso: pnpm precios-unitarios:actualizar <departamento> [carpeta con los PDF, por defecto ~/Downloads]
 */

type Fuente = {
  /** Nombre del PDF tal como lo publica la gobernación. */
  archivo: string;
  titulo: string;
  /** Año de los precios. */
  vigencia: number;
  /** Fecha de expedición o de la versión. */
  fecha: string;
  /** Separador decimal de las cantidades y rendimientos. */
  decimal: "," | ".";
  /** Capítulos que se toman de este archivo, por su número. */
  capitulos: number[];
};

type Listado = {
  departamento: string;
  entidad: string;
  pagina: string;
  notas: string[];
  fuentes: Fuente[];
};

const LISTADOS: Record<string, Listado> = {
  risaralda: {
    departamento: "Risaralda",
    entidad: "Gobernación de Risaralda, Secretaría de Infraestructura",
    pagina: "https://www.risaralda.gov.co/documentos/1221/precios-unitarios/",
    notas: [
      "Calculados en Pereira, área urbana. Para las áreas rurales de Pereira, Dosquebradas y La Virginia y para los demás municipios hay que adaptarlos, sobre todo con transporte.",
      "Son costo directo: no incluyen AIU ni transporte de materiales, que van como ítems aparte. PAGA, PMA y PGIO tampoco están incluidos.",
      "La mano de obra incluye prestaciones, salud e ICBF.",
      "La gobernación los publica como guía de referencia, no como precios obligatorios.",
    ],
    fuentes: [
      {
        archivo: "Precios Unitarios 2026-IPC-Infraestructura V5-30-06-26.pdf",
        titulo: "Precios Unitarios 2026 IPC Infraestructura V5 (instalaciones eléctricas)",
        vigencia: 2026,
        fecha: "2026-06-30",
        decimal: ",",
        capitulos: [3],
      },
      {
        archivo: "APU Todos los Items 2025.pdf",
        titulo: "APU Todos los Ítems 2025",
        vigencia: 2025,
        fecha: "2025-07-10",
        decimal: ".",
        capitulos: [0, 1, 2],
      },
    ],
  },
};

type Token = { x: number; y: number; ancho: number; texto: string };
type Fila = { pagina: number; y: number; tokens: Token[] };
type Columnas = { item: number; codigo: number; unidad: number; cantidad: number };
type Componente = [codigo: string, descripcion: string, unidad: string, cantidad: number, valorUnitario: number, rendimiento: number, parcial: number];
export type ItemApu = {
  codigo: string;
  descripcion: string;
  unidad: string;
  valor: number;
  capitulo: string;
  subcapitulo: string;
  fuente: number;
  componentes: Componente[];
};

// Algunos códigos mezclan separadores (03,05.06 o 3.18-35).
const CODIGO_ITEM = /^(G-\d{2}-\d{2}|\d{1,2}[-.,]\d{2}[-.,]\d{2,3})$/;
// Excel convirtió algún código de ítem en número de serie de fecha (43525).
const CODIGO_INSUMO = /^([A-Z][A-Z.,-]*\d[\d-]*|\d{1,2}[-.,]\d{2}[-.,]\d{2,3}|\d{5})$/;
const NUMERO = /^-?[\d.,]+$/;
const ENCABEZADOS = new Set(["ÍTEM", "CÓDIGO", "DESCRIPCIÓN", "RENDIMIENTO,", "DESPEDICIOS", "PARCIAL", "USOS,", "VR.", "CANT", "CANT.", "VR. UN."]);
const PIE = /^(Customer|Contacts|Page \d+ of \d+|Pág\. \d+ de \d+)$/;

async function filasDe(datos: Uint8Array): Promise<Fila[]> {
  const pdf = await getDocumentProxy(datos);
  const filas: Fila[] = [];
  try {
    for (let numero = 1; numero <= pdf.numPages; numero++) {
      const pagina = await pdf.getPage(numero);
      const { items } = await pagina.getTextContent();
      const tokens = items.flatMap((t) => ("str" in t && t.str.trim()
        ? [{ x: t.transform[4], y: t.transform[5], ancho: t.width, texto: t.str.trim() }]
        : []));
      // Superíndices como el 2 de M2 quedan unos puntos más arriba: se agrupan con su fila.
      tokens.sort((a, b) => b.y - a.y || a.x - b.x);
      const propias: Fila[] = [];
      for (const token of tokens) {
        const fila = propias.find((f) => Math.abs(f.y - token.y) <= 2.5);
        if (fila) fila.tokens.push(token);
        else propias.push({ pagina: numero, y: token.y, tokens: [token] });
      }
      for (const fila of propias) fila.tokens.sort((a, b) => a.x - b.x);
      filas.push(...propias);
      pagina.cleanup();
    }
  } finally {
    await pdf.loadingTask.destroy();
  }
  return filas;
}

/** Une el superíndice de una unidad (M + 2) que pdf.js entrega aparte y un poco más arriba. */
function unirSuperindices(filas: Fila[]) {
  for (let i = 0; i < filas.length; i++) {
    const fila = filas[i];
    for (const token of fila.tokens) {
      if (!/[A-Za-z]$/.test(token.texto)) continue;
      for (const vecina of filas.slice(Math.max(0, i - 1), i + 2)) {
        if (vecina.pagina !== fila.pagina) continue;
        const indice = vecina.tokens.findIndex((t) => t !== token && /^[23]$/.test(t.texto) &&
          Math.abs(t.x - (token.x + token.ancho)) < 3 && Math.abs(t.y - token.y) < 9);
        if (indice < 0) continue;
        token.texto += vecina.tokens[indice].texto;
        vecina.tokens.splice(indice, 1);
      }
    }
  }
  // Un superíndice que no encontró su unidad no es una línea de descripción.
  return filas.filter((f) => f.tokens.length && !f.tokens.every((t) => /^[23]$/.test(t.texto)));
}

function numero(texto: string, decimal: "," | ".") {
  const miles = decimal === "," ? "." : ",";
  const valor = Number(texto.replaceAll(miles, "").replace(decimal, "."));
  if (!Number.isFinite(valor)) throw new Error(`Número ilegible: ${texto}`);
  return valor;
}

function columnasDe(fila: Fila): Columnas | null {
  const x = (nombre: string) => fila.tokens.find((t) => t.texto === nombre)?.x;
  const item = x("ÍTEM"), codigo = x("CÓDIGO"), unidad = x("UN"), cantidad = x("CANT") ?? x("CANT.");
  return item != null && codigo != null && unidad != null && cantidad != null ? { item, codigo, unidad, cantidad } : null;
}

const texto = (tokens: Token[]) => tokens.map((t) => t.texto).join(" ").replace(/\s+/g, " ").trim();

type Evento =
  | { tipo: "item"; item: ItemApu; descripcion: string }
  | { tipo: "componente"; item: ItemApu; descripcion: string; datos: [codigo: string, unidad: string, cantidad: number, valorUnitario: number, rendimiento: number, parcial: number] }
  | { tipo: "linea"; texto: string }
  | { tipo: "corte" };

/**
 * Reparte las líneas sueltas de descripción. Excel centra cada celda en su
 * fila, así que una descripción de varias líneas deja tantas arriba como abajo
 * del código: las que siguen a un ítem o componente le pertenecen hasta igualar
 * las que tenía encima, y el resto va al siguiente.
 */
function repartir(eventos: Evento[]) {
  let arriba = 0;
  let anterior: Extract<Evento, { tipo: "item" | "componente" }> | null = null;
  let sueltas: string[] = [];
  const cerrar = (siguiente: Extract<Evento, { tipo: "item" | "componente" }> | null) => {
    const abajo = anterior ? Math.min(arriba, sueltas.length) : 0;
    if (anterior) anterior.descripcion = [anterior.descripcion, ...sueltas.slice(0, abajo)].filter(Boolean).join(" ");
    const encima = sueltas.slice(abajo);
    if (siguiente) siguiente.descripcion = [...encima, siguiente.descripcion].filter(Boolean).join(" ");
    else if (anterior) anterior.descripcion = [anterior.descripcion, ...encima].filter(Boolean).join(" ");
    arriba = encima.length;
    anterior = siguiente;
    sueltas = [];
  };
  for (const evento of eventos) {
    if (evento.tipo === "linea") sueltas.push(evento.texto);
    else if (evento.tipo === "corte") { cerrar(null); arriba = 0; }
    else cerrar(evento);
  }
  cerrar(null);
}

/** Lee los ítems con su análisis. Los del listado resumido, sin análisis, se descartan. */
export function leerApu(filasPdf: Fila[], fuente: number, decimal: "," | ".") {
  const filas = unirSuperindices(filasPdf);
  const eventos: Evento[] = [];
  let columnas: Columnas | null = null;
  let capitulo = "", subcapitulo = "";
  let actual: ItemApu | null = null;
  let tituloAbierto = false;

  for (const fila of filas) {
    const encabezado = columnasDe(fila);
    if (encabezado) {
      columnas = encabezado;
      continue;
    }
    const linea = texto(fila.tokens);
    if (fila.tokens.every((t) => ENCABEZADOS.has(t.texto) || PIE.test(t.texto)) || PIE.test(linea)) continue;
    if (/^G- ÍTEMS GENERALES$/.test(linea)) {
      capitulo = "G Ítems generales"; subcapitulo = ""; actual = null;
      eventos.push({ tipo: "corte" });
      continue;
    }
    const titulo = linea.match(/^0?(\d{1,2}) ?(?:-|\.-) (?:(\d{2}) )?([A-ZÁÉÍÓÚÑ].*)$/);
    if (titulo && !/\d[.,]\d{3}/.test(linea)) {
      if (titulo[2]) subcapitulo = `${Number(titulo[1])}-${titulo[2]} ${titulo[3]}`;
      else { capitulo = `${titulo[1]} ${titulo[3]}`; subcapitulo = ""; }
      tituloAbierto = !titulo[2];
      actual = null;
      eventos.push({ tipo: "corte" });
      continue;
    }
    // Algunos títulos de capítulo siguen en la línea de abajo.
    if (tituloAbierto && linea === linea.toUpperCase() && !/\d/.test(linea)) {
      capitulo += ` ${linea}`;
      continue;
    }
    tituloAbierto = false;
    if (!columnas) continue;
    const { item: xItem, codigo: xCodigo, unidad: xUnidad, cantidad: xCantidad } = columnas;
    // La unidad va centrada bajo UN: una ancha como Carga-Km empieza antes, pero termina después del encabezado.
    const esUnidad = (t: Token) => t.x + t.ancho > xUnidad + 2 && t.x < xCantidad - 8 && !NUMERO.test(t.texto);
    const descripcion = texto(fila.tokens.filter((t) => t.x >= xCodigo + 25 && !esUnidad(t) && t.x < xUnidad));
    const unidad = texto(fila.tokens.filter(esUnidad));
    const numeros = fila.tokens.filter((t) => t.x >= xUnidad - 12 && NUMERO.test(t.texto) && /\d/.test(t.texto));
    const codigoItem = fila.tokens.find((t) => t.x < (xItem + xCodigo) / 2 && CODIGO_ITEM.test(t.texto));
    const codigoInsumo = fila.tokens.find((t) => Math.abs(t.x - xCodigo) < 15 && CODIGO_INSUMO.test(t.texto));

    if (codigoItem && numeros.length) {
      actual = {
        codigo: codigoItem.texto.replace(/[.,]/g, "-").replace(/^0(?=\d-)/, ""),
        descripcion: "",
        unidad,
        valor: Math.round(numero(numeros.at(-1)!.texto, decimal)),
        capitulo,
        subcapitulo,
        fuente,
        componentes: [],
      };
      eventos.push({ tipo: "item", item: actual, descripcion });
    } else if (codigoInsumo && actual && numeros.length >= 4) {
      const [cantidad, valorUnitario, rendimiento, parcial] = numeros.slice(-4).map((t) => t.texto);
      eventos.push({
        tipo: "componente", item: actual, descripcion,
        datos: [codigoInsumo.texto, unidad, numero(cantidad, decimal), Math.round(numero(valorUnitario, decimal)), numero(rendimiento, decimal), Math.round(numero(parcial, decimal))],
      });
    } else if (descripcion && !numeros.length) {
      eventos.push({ tipo: "linea", texto: descripcion });
    }
  }
  repartir(eventos);
  const items: ItemApu[] = [];
  for (const evento of eventos) {
    if (evento.tipo === "item") {
      evento.item.descripcion = evento.descripcion;
      items.push(evento.item);
    } else if (evento.tipo === "componente") {
      const [codigo, unidad, ...valores] = evento.datos;
      evento.item.componentes.push([codigo, evento.descripcion, unidad, ...valores]);
    }
  }
  return items.filter((i) => i.componentes.length);
}

function revisar(items: ItemApu[]) {
  const problemas: string[] = [];
  for (const item of items) {
    if (!item.descripcion) problemas.push(`${item.codigo} sin descripción`);
    if (!item.unidad) problemas.push(`${item.codigo} sin unidad`);
    const suma = item.componentes.reduce((s, c) => s + c[6], 0);
    // El total redondea cada parcial: se tolera un peso por componente.
    if (Math.abs(suma - item.valor) > item.componentes.length + 1) {
      problemas.push(`${item.codigo} suma ${suma} y no ${item.valor}`);
    }
  }
  return problemas;
}

async function actualizar() {
  const clave = process.argv[2]?.toLowerCase();
  const listado = clave ? LISTADOS[clave] : undefined;
  if (!listado) throw new Error(`Indica el departamento: ${Object.keys(LISTADOS).join(", ")}`);
  const carpeta = process.argv[3] ?? join(process.env.HOME ?? "", "Downloads");
  const porCodigo = new Map<string, ItemApu>();
  const problemas: string[] = [];
  for (const [indice, fuente] of listado.fuentes.entries()) {
    const datos = new Uint8Array(await readFile(join(carpeta, fuente.archivo)));
    const items = leerApu(await filasDe(datos), indice, fuente.decimal)
      .filter((i) => fuente.capitulos.includes(i.codigo.startsWith("G-") ? 0 : Number(i.codigo.split("-")[0])));
    problemas.push(...revisar(items).map((p) => `${fuente.archivo}: ${p}`));
    let nuevos = 0;
    for (const item of items) {
      // La gobernación repite algún código en ítems distintos: se conservan los dos.
      const clave = `${item.codigo} ${item.descripcion}`;
      if (porCodigo.has(clave)) problemas.push(`${fuente.archivo}: ${item.codigo} repetido`);
      else { porCodigo.set(clave, item); nuevos++; }
    }
    console.log(`${fuente.archivo}: ${nuevos} ítems`);
  }
  if (problemas.length) throw new Error(`Revisa la lectura:\n${problemas.join("\n")}`);
  const items = [...porCodigo.values()];
  const salida = `contenido/precios-unitarios/${clave}.json`;
  await mkdir("contenido/precios-unitarios", { recursive: true });
  await writeFile(salida, JSON.stringify({ ...listado, fuentes: listado.fuentes.map((f) => ({ archivo: f.archivo, titulo: f.titulo, vigencia: f.vigencia, fecha: f.fecha, capitulos: f.capitulos })), items }) + "\n");
  console.log(`${items.length} ítems en ${salida}`);
}

if (import.meta.url === `file://${process.argv[1]}`) void actualizar();
