import "server-only";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { centavos, type CotizacionSimulador } from "@/lib/ai/herramientas/simulador-acuerdo-marco";
import { escaparXml } from "./xml";

/**
 * Llena el simulador de Dotaciones Escolares III (.xlsm): la solicitud
 * (SolCotizacion) y su resultado (ResumenCotizacion). Se edita el XML para
 * conservar las macros, los estilos y la protección. Las sedes y los ítems que
 * no caben en la plantilla se agregan con la misma forma que dejan los botones
 * del archivo, para que «Generar» siga sirviendo en Excel. El resumen va lleno
 * porque Google Sheets y Excel en el navegador no ejecutan las macros.
 */

export type DatosSimulador = {
  entidad?: string;
  direccionEntidad?: string;
  municipioEntidad?: string;
  comprador?: string;
  contacto?: string;
  correo?: string;
  telefono?: string;
  /** AAAA-MM-DD. */
  fechaInicio?: string;
  horario?: string;
  instalada?: boolean;
  /** Dirección de cada entrega, en el orden de la cotización. */
  direcciones: (string | undefined)[];
  gravamenes: { nombre: string; porcentaje: number }[];
};

/** El archivo no es el simulador que se conoce o trae otros precios. */
export class SimuladorDistintoError extends Error {}

/** Filas de una hoja vacía: la entrega ocupa cinco, luego su ítem y una en blanco. Desde `cola` todo baja si crece el pedido. */
type Esquema = { bloque: number; cola: number; gravamen: number; fin: string };
const SOLICITUD: Esquema = { bloque: 24, cola: 31, gravamen: 37, fin: "O40" };
const RESUMEN: Esquema = { bloque: 22, cola: 31, gravamen: 34, fin: "X106" };

const FILA = /<row\b[^>]*\/>|<row\b[^>]*>[\s\S]*?<\/row>/g;
const numeroDeFila = (xml: string) => Number(xml.match(/\br="(\d+)"/)![1]);
/** Una fila de la plantilla en otra posición. */
const moverFila = (xml: string, a: number) => xml.replace(/(<row\b[^>]*?\br=")\d+"/, `$1${a}"`).replace(/(<c\b[^>]*?\br="[A-Z]+)\d+"/g, `$1${a}"`);

type Valor = string | number | { formula: string; valor: string | number };
function poner(fila: string, columna: string, valor: Valor | undefined) {
  if (valor === undefined || valor === "") return fila;
  const patron = new RegExp(`<c r="(${columna}\\d+)"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  if (!patron.test(fila)) throw new SimuladorDistintoError(`La plantilla no tiene la celda ${columna} donde se esperaba`);
  return fila.replace(patron, (_, ref: string, atributos: string) => {
    const estilo = atributos.replace(/\st="[^"]*"/, "");
    if (typeof valor === "number") return `<c r="${ref}"${estilo}><v>${valor}</v></c>`;
    if (typeof valor === "object" && typeof valor.valor === "number") return `<c r="${ref}"${estilo}><f>${escaparXml(valor.formula)}</f><v>${valor.valor}</v></c>`;
    if (typeof valor === "object") return `<c r="${ref}"${estilo} t="str"><f>${escaparXml(valor.formula)}</f><v>${escaparXml(String(valor.valor))}</v></c>`;
    return `<c r="${ref}"${estilo} t="inlineStr"><is><t xml:space="preserve">${escaparXml(valor)}</t></is></c>`;
  });
}

/** Número de serie de Excel de una fecha AAAA-MM-DD. */
const serie = (fecha: string) => Math.round(Date.parse(`${fecha}T00:00:00Z`) / 86_400_000) + 25_569;
const plano = (s: unknown) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, " ").trim().toUpperCase();
const DEPARTAMENTOS: Record<string, string> = { "NORTE DE SANTANDER": "N DE SANTANDER", "BOGOTA D C": "BOGOTA" };

function leerListas(bytes: Uint8Array) {
  const libro = XLSX.read(bytes, { sheets: ["SolCotizacion", "ResumenCotizacion", "Consolidado", "LISTAS2", "Tiempos_Entrega"] });
  const filas = (hoja: string) => {
    const h = libro.Sheets[hoja];
    if (!h) throw new SimuladorDistintoError(`El archivo no tiene la hoja ${hoja}`);
    return XLSX.utils.sheet_to_json<unknown[]>(h, { header: 1, defval: null, range: 0 });
  };
  const celda = (ref: string, hoja = "SolCotizacion") => String(libro.Sheets[hoja]?.[ref]?.v ?? "").trim();
  const rotulos = { A2: "Dotaciones Escolares III", A24: "Dirección de entrega", C28: "Item", A35: "Gravámenes adicionales (estampillas)", D38: "Total porcentaje:" };
  for (const [ref, rotulo] of Object.entries(rotulos)) {
    if (celda(ref) !== rotulo) throw new SimuladorDistintoError(`Cambió la hoja de solicitud del simulador (${ref}) o el archivo no está vacío`);
  }
  for (const [ref, rotulo] of Object.entries({ A22: "Dirección de entrega", U26: "Valor", T28: "Sub Total", T30: "Valor Total", D35: "Total porcentaje:" })) {
    if (celda(ref, "ResumenCotizacion") !== rotulo) throw new SimuladorDistintoError(`Cambió la hoja de resumen del simulador (${ref}) o el archivo no está vacío`);
  }
  if (celda("A29") !== "1" || celda("C29")) throw new SimuladorDistintoError("El simulador debe estar vacío, como se descarga de Colombia Compra");
  return { version: celda("B3"), consolidado: filas("Consolidado"), municipios: filas("LISTAS2"), tiempos: filas("Tiempos_Entrega") };
}

/** Revisa que el archivo dé los mismos precios que la cotización y toma de él los nombres exactos de sus listas. */
function comprobarCatalogo(consolidado: unknown[][], cotizacion: CotizacionSimulador) {
  const columna = consolidado[0].findIndex((c) => String(c ?? "").replace(/[ "]/g, " ").replace(/\s+/g, " ").trim() === cotizacion.proveedor);
  if (columna < 0) throw new SimuladorDistintoError(`El simulador no tiene al proveedor ${cotizacion.proveedor}`);
  const items = new Map<string, { nombre: string; detalle: string; segmento: string; articulo: string; region: string }>();
  const filas = new Map(consolidado.slice(1).map((f) => [`${String(f[3]).trim()}|${String(f[7]).trim()}|${String(f[4]).trim().slice(0, 3)}`, f]));
  for (const entrega of cotizacion.entregas) {
    for (const linea of entrega.lineas) {
      const fila = filas.get(`${cotizacion.region}|Zona ${entrega.zona}|${linea.codigo}`);
      if (!fila || Math.abs(Number(fila[columna]) - linea.precio) > 0.01) {
        throw new SimuladorDistintoError(`El simulador trae otro precio para el ítem ${linea.codigo}. Hay que actualizar el catálogo de Hugo con esa versión`);
      }
      items.set(linea.codigo, { nombre: String(fila[4]), detalle: String(fila[5] ?? ""), segmento: String(fila[1]), articulo: String(fila[2]), region: String(fila[3]) });
    }
  }
  return items;
}

/** Días de entrega de la hoja Tiempos_Entrega: el mayor de las líneas. Sin fila que aplique, 60, como la macro. */
function diasDeEntrega(tiempos: unknown[][], segmento: string, zona: number, lineas: { articulo: string; cantidad: number }[]) {
  return Math.max(
    ...lineas.map((l) => {
      const fila = tiempos.find((f) => f[0] === segmento && f[1] === l.articulo && Number(f[2]) <= l.cantidad && Number(f[3]) >= l.cantidad);
      return fila ? Number(fila[3 + zona]) : 60;
    }),
  );
}

const cambiarRef = (ref: string, fila: (n: number) => number) => ref.replace(/([A-Z]+)(\d+)/g, (_, c: string, n: string) => `${c}${fila(Number(n))}`);

/** Los campos obligatorios que el botón de generar rechaza vacíos. */
export function camposVacios(datos: DatosSimulador): string[] {
  const faltan: [unknown, string][] = [
    [datos.entidad, "nombre de la entidad"], [datos.direccionEntidad, "dirección de la entidad"], [datos.municipioEntidad, "municipio de la entidad"],
    [datos.comprador, "funcionario comprador"], [datos.contacto, "persona de contacto"], [datos.correo, "correo de contacto"], [datos.telefono, "teléfono de contacto"],
    [datos.horario, "horario de entrega"], [datos.instalada !== undefined, "si requiere instalación"], [datos.direcciones.every(Boolean), "dirección de cada entrega"],
    [datos.fechaInicio, "fecha de inicio estimada"],
  ];
  return faltan.flatMap(([valor, nombre]) => (valor ? [] : [nombre]));
}

const columnaANumero = (c: string) => [...c].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0);

/**
 * Las listas desplegables de región, zona, artículo e ítem (hoja oculta L3)
 * para el segmento y la región de la cotización. La macro las rehace cuando
 * alguien los elige a mano. El archivo trae las del último que lo guardó.
 */
function llenarListas(xml: string, consolidado: unknown[][], segmento: string, region: string) {
  const delSegmento = consolidado.slice(1).filter((f) => f[1] === segmento);
  const deRegion = delSegmento.filter((f) => f[3] === region);
  const listas: [string[], unknown[][]][] = [
    [["I", "J"], delSegmento.map((f) => [f[1], f[3]])],
    [["T", "U", "V"], deRegion.map((f) => [f[1], f[3], f[7]])],
    [["AG", "AH", "AI"], deRegion.map((f) => [f[1], f[3], f[2]])],
    // El desplegable de ítems toma un tramo seguido por artículo.
    [["AT", "AU", "AV", "AW"], deRegion.map((f) => [f[1], f[3], f[2], f[4]]).sort((a, b) => String(a[2]).localeCompare(String(b[2])))],
  ];
  const criterios: Record<string, string> = { L: segmento, X: segmento, Y: region, AK: segmento, AL: region, AY: segmento, AZ: region };
  const nuevas = new Map<number, Map<string, string>>();
  const anotar = (fila: number, columna: string, valor: unknown) => nuevas.set(fila, (nuevas.get(fila) ?? new Map()).set(columna, String(valor)));
  for (const [columna, valor] of Object.entries(criterios)) anotar(5, columna, valor);
  for (const [columnas, filas] of listas) {
    const unicas = [...new Map(filas.map((f) => [f.join("|"), f])).values()];
    unicas.forEach((f, i) => f.forEach((valor, c) => anotar(5 + i, columnas[c], valor)));
  }
  const rehechas = new Set(listas.flatMap(([columnas]) => columnas));
  const filas = new Map([...xml.matchAll(FILA)].map((m) => [numeroDeFila(m[0]), m[0]]));
  for (const n of nuevas.keys()) if (!filas.has(n)) filas.set(n, `<row r="${n}"/>`);
  const cuerpo = [...filas].sort((a, b) => a[0] - b[0]).map(([n, fila]) => {
    if (n < 5) return fila;
    const valores = nuevas.get(n) ?? new Map<string, string>();
    const celdas = new Map([...fila.matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)].map((m) => [m[1], m[0]]));
    for (const columna of new Set([...rehechas, ...valores.keys()])) {
      const estilo = celdas.get(columna)?.match(/^<c\b[^>]*?(\ss="\d+")/)?.[1] ?? "";
      const vacia = `<c r="${columna}${n}"${estilo}/>`;
      if (valores.has(columna)) celdas.set(columna, poner(vacia, columna, valores.get(columna)));
      else if (celdas.has(columna)) celdas.set(columna, vacia);
    }
    const apertura = fila.match(/^<row\b[^>]*?(?=\/?>)/)![0];
    return `${apertura}>${[...celdas].sort((a, b) => columnaANumero(a[0]) - columnaANumero(b[0])).map(([, c]) => c).join("")}</row>`;
  });
  return conFilas(xml, cuerpo);
}

/** La hoja con otras filas. */
const conFilas = (xml: string, filas: string[]) =>
  xml.slice(0, xml.indexOf("<sheetData>") + "<sheetData>".length) + filas.join("") + xml.slice(xml.indexOf("</sheetData>"));

type Valores = Record<string, Valor | undefined>;
type EntregaHoja = {
  /** Valores de las cuatro filas de datos. */
  datos: (fila: number) => Valores[];
  items: ((fila: number, filaGravamenes: number) => Valores)[];
};
/** Los totales del resumen, en las tres filas que siguen al último ítem de cada entrega. */
type Totales = { subtotal: number; iva: number; total: number }[];

/** Escribe una entrega por bloque, baja lo que sigue y repite uniones, formatos y listas en cada bloque. */
function armarHoja(
  xml: string,
  { bloque, cola: inicioCola, gravamen, fin }: Esquema,
  cabecera: Record<number, Valores>,
  entregas: EntregaHoja[],
  gravamenes: { nombre: string; porcentaje: number }[],
  resumen?: { totales: Totales; proveedor: string; total: number },
) {
  const item = bloque + 5;
  const separador = bloque + 6;
  const totalGravamenes = gravamen + 1;
  const plantillas = new Map([...xml.matchAll(FILA)].map((m) => [numeroDeFila(m[0]), m[0]]));
  const base = (n: number) => {
    const fila = plantillas.get(n);
    if (!fila) throw new SimuladorDistintoError(`A una hoja del simulador le falta la fila ${n}`);
    return fila;
  };
  const enOrden = [...plantillas].sort((a, b) => a[0] - b[0]);
  const llenar = (fila: string, valores: Valores = {}) => Object.entries(valores).reduce((f, [c, v]) => poner(f, c, v), fila);

  // Cuánto baja todo se sabe de antemano: las fórmulas del resumen nombran la fila de los gravámenes.
  const baja = entregas.reduce((t, e) => t + 6 + e.items.length, 0) - 7;
  const extra = Math.max(0, gravamenes.length - 1);
  const nueva = (n: number) => n + (n < inicioCola ? 0 : baja) + (n >= totalGravamenes ? extra : 0);
  const primerGravamen = nueva(gravamen);
  const filaGravamenes = nueva(totalGravamenes);

  const salida = new Map<number, string>();
  const posiciones = new Map<number, number[]>();
  const ocupar = (origen: number, fila: number) => posiciones.set(origen, [...(posiciones.get(origen) ?? []), fila]);
  let actual = bloque;
  const escribir = (origen: number, valores?: Valores) => {
    salida.set(actual, llenar(moverFila(base(origen), actual), valores));
    ocupar(origen, actual);
    actual++;
  };

  for (const [n, fila] of enOrden) if (n < bloque) salida.set(n, llenar(fila, cabecera[n]));
  const finales: number[] = [];
  for (const entrega of entregas) {
    entrega.datos(actual).forEach((valores, i) => escribir(bloque + i, valores));
    escribir(bloque + 4);
    for (const valores of entrega.items) escribir(item, valores(actual, filaGravamenes));
    finales.push(actual);
    escribir(separador);
  }
  if (resumen) {
    for (let n = separador + 1; n < inicioCola; n++) salida.set(actual, moverFila(`<row r="${n}" ht="15" customHeight="1"/>`, actual++));
  }
  for (const [n, fila] of enOrden) {
    if (n < inicioCola) continue;
    if (n === gravamen && gravamenes.length) {
      gravamenes.forEach((g, i) => salida.set(primerGravamen + i, llenar(moverFila(fila, primerGravamen + i), { A: i + 1, B: g.nombre, F: g.porcentaje })));
    } else if (n === totalGravamenes) {
      const suma = gravamenes.reduce((t, g) => t + g.porcentaje, 0);
      salida.set(nueva(n), llenar(moverFila(fila, nueva(n)), { F: { formula: `SUM(F${primerGravamen}:F${nueva(n) - 1})`, valor: suma } }));
    } else salida.set(nueva(n), moverFila(fila, nueva(n)));
  }

  const unionesNuevas: string[] = [];
  if (resumen) {
    // El IVA y el total de una entrega quedan al lado de las primeras filas de la siguiente, como los deja la macro.
    const celdasDeTotal = (n: number) => [...base(n).matchAll(/<c r="[O-W]\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)].map((m) => m[0]).join("");
    const agregar = (fila: number, celdas: string) =>
      salida.set(fila, salida.get(fila)!.replace(/^(<row\b[^>]*?)\/>$/, "$1></row>").replace(/(?=<c r="X|<\/row>)/, moverFila(celdas, fila)));
    finales.forEach((fila, e) => {
      const { subtotal, iva, total } = resumen.totales[e];
      const items = entregas[e].items.length;
      for (const mas of [1, 2]) {
        agregar(fila + mas, celdasDeTotal(separador + mas));
        ocupar(separador + mas, fila + mas);
      }
      const formula = (n: number, texto: string, valor: number) => salida.set(n, poner(salida.get(n)!, "U", { formula: texto, valor }));
      formula(fila, `SUM($U$${fila - items}:$W$${fila - 1})`, subtotal);
      formula(fila + 1, `ROUND(U${fila}*0.19,2)`, iva);
      formula(fila + 2, `SUM(U${fila}:W${fila + 1})`, total);
    });
    // La hoja oficial no muestra el proveedor ni la suma de las entregas. Van junto al último total: «Generar» borra esas filas.
    const estilo = (n: number, c: string) => base(n).match(new RegExp(`<c r="${c}\\d+"[^>]*?(\\ss="\\d+")`))?.[1] ?? "";
    const ultima = finales.at(-1)!;
    const lineas: [string, Valor][] = [
      ["Proveedor de menor total", resumen.proveedor],
      ["Total de todas las entregas", { formula: `ROUND((${finales.map((f) => `U${f}`).join("+")})*1.19,2)`, valor: resumen.total }],
    ];
    lineas.forEach(([rotulo, valor], i) => {
      const n = ultima + 1 + i;
      const celdas = `${["H", "I", "J"].map((c) => `<c r="${c}${n}"${estilo(separador, "T")}/>`).join("")}<c r="K${n}"${estilo(separador, "U")}/><c r="L${n}"${estilo(separador, "V")}/><c r="M${n}"${estilo(separador, "V")}/><c r="N${n}"${estilo(separador, "W")}/>`;
      salida.set(n, salida.get(n)!.replace(/(?=<c r="O)/, poner(poner(celdas, "H", rotulo), "K", valor)));
      unionesNuevas.push(`H${n}:J${n}`, `K${n}:N${n}`);
    });
    // La celda auxiliar R1 repite el porcentaje de los gravámenes.
    salida.set(1, llenar(salida.get(1)!, { R: { formula: `F${filaGravamenes}`, valor: gravamenes.reduce((t, g) => t + g.porcentaje, 0) } }));
  }

  /** Un rango de la plantilla en todas sus posiciones nuevas: los de una entrega se repiten en cada bloque. */
  const repetir = (ref: string): string[] => {
    const origen = Number(ref.match(/\d+/)![0]);
    const copias = posiciones.get(origen);
    if (copias) return copias.map((n) => cambiarRef(ref, () => n));
    if (origen === gravamen && extra) return Array.from({ length: extra + 1 }, (_, i) => cambiarRef(ref, () => primerGravamen + i));
    return [cambiarRef(ref, nueva)];
  };
  const repetirLista = (refs: string) => refs.split(" ").flatMap(repetir).join(" ");
  const armada = conFilas(xml, [...salida].sort((a, b) => a[0] - b[0]).map(([, fila]) => fila));
  const hasta = armada.indexOf("</sheetData>");
  const cola = armada.slice(hasta);
  const uniones = [...[...cola.matchAll(/<mergeCell ref="([^"]+)"\/>/g)].flatMap((m) => repetir(m[1])), ...unionesNuevas];
  const hoja =
    armada.slice(0, hasta).replace(/<dimension ref="[^"]*"\/>/, `<dimension ref="A1:${cambiarRef(fin, nueva)}"/>`) +
    cola
      .replace(/<mergeCells[\s\S]*?<\/mergeCells>/, `<mergeCells count="${uniones.length}">${uniones.map((r) => `<mergeCell ref="${r}"/>`).join("")}</mergeCells>`)
      // La fórmula de un formato condicional es relativa a la primera celda de su rango.
      .replace(/<conditionalFormatting sqref="([A-Z]+)(\d+)[\s\S]*?<\/conditionalFormatting>/g, (cf, c: string, n: string) => {
        const primera = Number(repetir(`${c}${n}`)[0].match(/\d+/)![0]);
        return cf.replace(/<formula>ISERROR\(([A-Z]+)\d+\)<\/formula>/g, (_, col: string) => `<formula>ISERROR(${col}${primera})</formula>`);
      })
      .replace(/(<(?:conditionalFormatting|dataValidation)\b[^>]*\bsqref=")([^"]+)"/g, (_, a: string, refs: string) => `${a}${repetirLista(refs)}"`)
      .replace(/<xm:sqref>([^<]+)<\/xm:sqref>/g, (_, refs: string) => `<xm:sqref>${repetirLista(refs)}</xm:sqref>`);
  return { hoja, nueva };
}

export async function llenarSimulador(plantilla: Uint8Array, cotizacion: CotizacionSimulador, datos: DatosSimulador) {
  const { version, consolidado, municipios, tiempos } = leerListas(plantilla);
  const items = comprobarCatalogo(consolidado, cotizacion);
  const zip = await JSZip.loadAsync(plantilla);
  const leer = async (ruta: string) => {
    const archivo = zip.file(ruta);
    if (!archivo) throw new SimuladorDistintoError(`Al simulador le falta ${ruta}`);
    return archivo.async("string");
  };
  const libro = await leer("xl/workbook.xml");
  const relaciones = await leer("xl/_rels/workbook.xml.rels");
  const rutaHoja = (nombre: string) => {
    const id = libro.match(new RegExp(`<sheet\\b[^>]*\\bname="${nombre}"[^>]*\\br:id="([^"]+)"`))?.[1];
    const relacion = [...relaciones.matchAll(/<Relationship\b[^>]*>/g)].find((m) => m[0].includes(`Id="${id}"`))?.[0];
    const destino = relacion?.match(/\bTarget="([^"]+)"/)?.[1];
    if (!destino) throw new SimuladorDistintoError(`El archivo no tiene la hoja ${nombre}`);
    return `xl/${destino}`;
  };
  const { segmento, region } = items.values().next().value!;
  const inicio = datos.fechaInicio ? serie(datos.fechaInicio) : undefined;
  const gravamenes = datos.gravamenes.filter((g) => g.porcentaje > 0);

  const cabecera = (contacto: string | undefined): Record<number, Valores> => ({
    6: { C: datos.entidad, K: contacto },
    8: { C: datos.direccionEntidad, K: datos.correo },
    10: { C: datos.municipioEntidad, K: datos.telefono && /^\d{10}$/.test(datos.telefono) ? Number(datos.telefono) : undefined },
    12: { C: datos.comprador },
    14: { C: inicio },
    18: { C: segmento, G: region },
  });
  const entregas = (conPrecios: boolean) =>
    cotizacion.entregas.map((entrega, e): EntregaHoja => {
      const departamento = DEPARTAMENTOS[plano(entrega.departamento)] ?? plano(entrega.departamento);
      const zona = `Zona ${entrega.zona}`;
      const lugar = municipios.find((f) => String(f[31]).trim() === cotizacion.region && plano(f[27]) === departamento && plano(f[29]) === plano(entrega.municipio));
      if (lugar && String(lugar[30]).trim() !== zona) throw new SimuladorDistintoError(`El simulador pone a ${entrega.municipio} en otra zona de entrega`);
      const lineas = entrega.lineas.map((l) => ({ ...l, ...items.get(l.codigo)! }));
      const instalacion = datos.instalada === undefined ? "" : datos.instalada ? "Instalación y distribución de mobiliario" : "Entrega en la sede educativa sin instalación";
      return {
        datos: (fila) => [
          { C: datos.direcciones[e], F: zona, J: String(lugar?.[27] ?? departamento), M: String(lugar?.[29] ?? entrega.municipio.toUpperCase()) },
          { E: datos.horario, N: datos.instalada === undefined ? undefined : datos.instalada ? "Si" : "No" },
          { E: { formula: `IF(N${fila + 1}="SI","Instalación y distribución de mobiliario",IF(N${fila + 1}="NO","Entrega en la sede educativa sin instalación",""))`, valor: instalacion } },
          { E: inicio === undefined ? undefined : inicio + diasDeEntrega(tiempos, segmento, entrega.zona, lineas) },
        ],
        items: lineas.map((l, i) => (fila, filaGravamenes) => ({
          A: i + 1, B: l.articulo, C: l.nombre, D: { formula: `+IFERROR(VLOOKUP(C${fila},Consolidado!$E:$F,2,FALSE),"")`, valor: l.detalle }, K: l.cantidad,
          ...(conPrecios && {
            O: l.precio,
            R: { formula: `ROUND(O${fila}/(1-F$${filaGravamenes}),2)`, valor: l.precioMaximo },
            U: { formula: `ROUND(R${fila}*K${fila},2)`, valor: l.valor },
            X: `${region}${zona}${l.nombre}`,
          }),
        })),
      };
    });

  const solicitud = armarHoja(await leer(rutaHoja("SolCotizacion")), SOLICITUD, cabecera(datos.contacto), entregas(false), gravamenes);
  // El resumen rotula NIT la celda donde la macro copia el contacto: se deja vacía.
  const resumen = armarHoja(await leer(rutaHoja("ResumenCotizacion")), RESUMEN, cabecera(undefined), entregas(true), gravamenes, {
    totales: cotizacion.entregas.map(({ lineas }) => {
      const subtotal = centavos(lineas.reduce((t, l) => t + l.valor, 0));
      const iva = centavos(subtotal * 0.19);
      return { subtotal, iva, total: centavos(subtotal + iva) };
    }),
    proveedor: cotizacion.proveedor,
    total: cotizacion.total,
  });

  // Los botones de los gravámenes bajan con su fila. Las filas de los anclajes empiezan en cero.
  const anclaje = (n: string) => String(solicitud.nueva(Number(n) + 1) - 1);
  const bajarBotones = (s: string) => s.replace(/<xdr:row>(\d+)<\/xdr:row>/g, (_, n: string) => `<xdr:row>${anclaje(n)}</xdr:row>`);
  zip.file(rutaHoja("SolCotizacion"), bajarBotones(solicitud.hoja));
  zip.file(rutaHoja("ResumenCotizacion"), resumen.hoja);
  zip.file(rutaHoja("L3"), llenarListas(await leer(rutaHoja("L3")), consolidado, segmento, region));
  zip.file("xl/drawings/drawing1.xml", bajarBotones(await leer("xl/drawings/drawing1.xml")));
  zip.file(
    "xl/drawings/vmlDrawing1.vml",
    (await leer("xl/drawings/vmlDrawing1.vml")).replace(/(<x:Anchor>\s*)([\d,\s]+)(<\/x:Anchor>)/g, (_, a: string, valores: string, c: string) => {
      const v = valores.split(",").map((x) => x.trim());
      v[2] = anclaje(v[2]);
      v[6] = anclaje(v[6]);
      return `${a}${v.join(", ")}${c}`;
    }),
  );
  // La cadena de cálculo nombra celdas que se movieron: Excel la rehace al abrir.
  zip.remove("xl/calcChain.xml");
  zip.file("[Content_Types].xml", (await leer("[Content_Types].xml")).replace(/<Override[^>]*calcChain[^>]*\/>/, ""));
  zip.file("xl/_rels/workbook.xml.rels", relaciones.replace(/<Relationship\b[^>]*calcChain[^>]*\/>/, ""));
  return { bytes: await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }), version };
}
