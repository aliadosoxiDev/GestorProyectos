import "server-only";
import JSZip from "jszip";
import proj4 from "proj4";
import { piezaDeCapa } from "@/lib/capas-mapa";

/**
 * Lee el .zip de una capa de mapa (shapefile) y la resume en texto para el
 * modelo: qué dibuja, cuánto mide, dónde queda y su tabla de atributos.
 */

/** Elementos de la capa que se listan con su medida y sus atributos. */
const MAX_ELEMENTOS = 60;

type Punto = [x: number, y: number];
type Forma = "punto" | "línea" | "polígono" | "otra";
/** Un elemento de la capa: sus partes (anillos, tramos) o sus puntos en una sola parte. */
type Elemento = Punto[][];
type Geometria = { forma: Forma; elementos: Elemento[] };

const FORMAS: Record<number, Forma> = { 1: "punto", 8: "punto", 3: "línea", 5: "polígono" };
const PLURALES: Record<Forma, string> = { punto: "puntos", línea: "líneas", polígono: "polígonos", otra: "elementos" };

/** Lee la geometría de un .shp. Las variantes con Z y M (11 a 28) guardan X y Y en el mismo lugar. */
export function leerShp(bytes: Uint8Array): Geometria {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getInt32(0) !== 9994) throw new Error("El .shp no es válido");
  const forma = FORMAS[v.getInt32(32, true) % 10] ?? "otra";
  const elementos: Elemento[] = [];
  const punto = (pos: number): Punto => [v.getFloat64(pos, true), v.getFloat64(pos + 8, true)];

  for (let pos = 100; pos + 12 <= bytes.byteLength; ) {
    const inicio = pos + 8;
    const tipo = v.getInt32(inicio, true);
    pos = inicio + v.getInt32(pos + 4) * 2;
    if (pos <= inicio) throw new Error("El .shp está dañado");
    const base = tipo === 31 ? 0 : tipo % 10;
    if (base === 1) {
      elementos.push([[punto(inicio + 4)]]);
    } else if (base === 8) {
      const total = v.getInt32(inicio + 36, true);
      elementos.push([Array.from({ length: total }, (_, i) => punto(inicio + 40 + i * 16))]);
    } else if (base === 3 || base === 5) {
      const partes = v.getInt32(inicio + 36, true);
      const total = v.getInt32(inicio + 40, true);
      const puntos = inicio + 44 + partes * 4;
      const cortes = Array.from({ length: partes }, (_, i) => v.getInt32(inicio + 44 + i * 4, true));
      elementos.push(
        cortes.map((desde, i) => Array.from({ length: (cortes[i + 1] ?? total) - desde }, (_, j) => punto(puntos + (desde + j) * 16))),
      );
    } else {
      // Sin geometría: se conserva el lugar para que coincida con su fila de la tabla.
      elementos.push([]);
    }
  }
  return { forma, elementos };
}

/** Decodifica los textos de la tabla según el .cpg. Sin él, UTF-8 si es válido y si no Windows-1252. */
function decodificador(cpg: string | null): (bytes: Uint8Array) => string {
  const latino = new TextDecoder("windows-1252");
  if (cpg && /1252|8859|ansi|latin/i.test(cpg)) return (b) => latino.decode(b);
  if (cpg && /utf-?8|65001/i.test(cpg)) {
    const utf8 = new TextDecoder("utf-8");
    return (b) => utf8.decode(b);
  }
  const estricto = new TextDecoder("utf-8", { fatal: true });
  return (b) => {
    try {
      return estricto.decode(b);
    } catch {
      return latino.decode(b);
    }
  };
}

/** Lee la tabla de atributos (.dbf). La fila i es la del elemento i del .shp. */
export function leerDbf(bytes: Uint8Array, cpg: string | null, maxFilas = Infinity): { columnas: string[]; filas: string[][]; total: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const texto = decodificador(cpg);
  const total = v.getUint32(4, true);
  const encabezado = v.getUint16(8, true);
  const largoFila = v.getUint16(10, true);
  const campos: { nombre: string; tipo: string; desde: number; largo: number }[] = [];
  let desde = 1;
  for (let pos = 32; pos + 32 <= encabezado && bytes[pos] !== 0x0d; pos += 32) {
    const crudo = bytes.subarray(pos, pos + 11);
    const fin = crudo.indexOf(0);
    const largo = bytes[pos + 16]!;
    campos.push({ nombre: texto(fin < 0 ? crudo : crudo.subarray(0, fin)).trim(), tipo: String.fromCharCode(bytes[pos + 11]!), desde, largo });
    desde += largo;
  }
  const filas: string[][] = [];
  for (let i = 0; i < Math.min(total, maxFilas); i++) {
    const inicio = encabezado + i * largoFila;
    if (inicio + largoFila > bytes.byteLength) break;
    filas.push(
      campos.map(({ tipo, desde, largo }) => {
        const valor = texto(bytes.subarray(inicio + desde, inicio + desde + largo)).replaceAll("\u0000", "").replace(/\s+/g, " ").trim();
        // Un número vacío se guarda como asteriscos.
        if (/^\*+$/.test(valor)) return "";
        return tipo === "D" ? valor.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3") : valor;
      }),
    );
  }
  return { columnas: campos.map((c) => c.nombre), filas, total };
}

type Sistema = {
  nombre: string;
  aGrados: (p: Punto) => Punto;
  /** Metros por unidad si el área en el plano es representativa. Null en grados y en Web Mercator, que la deforma. */
  metros: number | null;
  /** El datum coincide con WGS 84 a escala de proyecto. */
  datumActual: boolean;
};

/** Interpreta el .prj (WKT). Null si no se reconoce: sin sistema no se puede ubicar la capa. */
export function leerSistema(wkt: string): Sistema | null {
  const nombre = wkt.match(/^\s*(PROJCS|GEOGCS)\s*\[\s*"([^"]+)"/i);
  if (!nombre) return null;
  const datum = wkt.match(/DATUM\s*\[\s*"([^"]+)"/i)?.[1] ?? "";
  const comun = { nombre: nombre[2]!.replaceAll("_", " "), datumActual: /magna|wgs|sirgas|itrf/i.test(datum) };
  if (nombre[1]!.toUpperCase() === "GEOGCS") return { ...comun, aGrados: (p) => p, metros: null };
  try {
    const conversion = proj4(wkt, "EPSG:4326");
    const trasParametros = wkt.slice(wkt.toUpperCase().lastIndexOf("PARAMETER"));
    const unidad = Number(trasParametros.match(/UNIT\s*\[\s*"[^"]*"\s*,\s*([\d.eE+-]+)/i)?.[1]);
    const deforma = /web.?mercator|mercator_auxiliary|pseudo.?mercator|popular.?visualisation/i.test(wkt);
    return { ...comun, aGrados: (p) => conversion.forward([p[0], p[1]]) as Punto, metros: unidad > 0 && !deforma ? unidad : null };
  } catch {
    return null;
  }
}

const RAD = Math.PI / 180;
const A = 6_378_137;
const E2 = 0.00669438002290079;
const E = Math.sqrt(E2);

/** q de la latitud autálica: con ella el área sobre el elipsoide es exacta. */
function q(lat: number) {
  const s = Math.sin(lat * RAD);
  return (1 - E2) * (s / (1 - E2 * s * s) - Math.log((1 - E * s) / (1 + E * s)) / (2 * E));
}

/** Suma con signo de los anillos: los huecos van en sentido contrario y se restan. */
function areaPlana(anillos: Punto[][]): number {
  let suma = 0;
  for (const anillo of anillos) {
    // Relativo al primer punto: con coordenadas de millones se pierde precisión.
    const [ox, oy] = anillo[0] ?? [0, 0];
    for (let i = 0; i < anillo.length; i++) {
      const [x1, y1] = anillo[i]!;
      const [x2, y2] = anillo[(i + 1) % anillo.length]!;
      suma += (x1 - ox) * (y2 - oy) - (x2 - ox) * (y1 - oy);
    }
  }
  return Math.abs(suma / 2);
}

/** Área en m² sobre el elipsoide, de anillos en grados. */
export const areaGeodesica = (anillos: Punto[][]) =>
  areaPlana(anillos.map((anillo) => anillo.map(([lon, lat]): Punto => [lon * RAD * A, (A * q(lat)) / 2])));

/** Longitud en metros de tramos en grados. */
function longitudGeodesica(partes: Punto[][]): number {
  let metros = 0;
  for (const parte of partes) {
    for (let i = 1; i < parte.length; i++) {
      const [lon1, lat1] = parte[i - 1]!;
      const [lon2, lat2] = parte[i]!;
      const media = ((lat1 + lat2) / 2) * RAD;
      const w = 1 - E2 * Math.sin(media) ** 2;
      metros += Math.hypot(((A * (1 - E2)) / w ** 1.5) * (lat2 - lat1) * RAD, (A / Math.sqrt(w)) * Math.cos(media) * (lon2 - lon1) * RAD);
    }
  }
  return metros;
}

/** Límites de Colombia continental e insular, con holgura. */
const enColombia = (lon: number, lat: number) => lon > -82.5 && lon < -66.5 && lat > -4.6 && lat < 14;

const cifra = (n: number, decimales = 2) => n.toLocaleString("es-CO", { maximumFractionDigits: decimales });
const hectareas = (m2: number) => `${cifra(m2 / 10_000, 4)} ha`;
const coordenada = (lon: number, lat: number) => `latitud ${lat.toFixed(6)}, longitud ${lon.toFixed(6)}`;
const celda = (valor: string) => valor.replaceAll("|", "/");

function limites(elementos: Elemento[]) {
  let [oeste, sur, este, norte] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const partes of elementos) {
    for (const parte of partes) {
      for (const [x, y] of parte) {
        oeste = Math.min(oeste, x);
        este = Math.max(este, x);
        sur = Math.min(sur, y);
        norte = Math.max(norte, y);
      }
    }
  }
  return { oeste, sur, este, norte };
}

/** El texto de una capa a partir de sus archivos ya descomprimidos. */
export function resumirCapa(capa: { nombre: string; shp: Uint8Array; dbf: Uint8Array | null; prj: string | null; cpg: string | null }): string {
  const { forma, elementos } = leerShp(capa.shp);
  const sistema = capa.prj ? leerSistema(capa.prj) : null;
  const tabla = capa.dbf ? leerDbf(capa.dbf, capa.cpg, MAX_ELEMENTOS) : null;
  const lineas = [
    `[Capa de mapa ${capa.nombre} (shapefile). Medidas calculadas por el sistema a partir de la geometría, no declaradas en un documento.]`,
    `Contenido: ${cifra(elementos.length)} ${elementos.length === 1 ? (forma === "otra" ? "elemento" : forma) : PLURALES[forma]}`,
  ];
  /** Medida de cada elemento, para la tabla. */
  let medidas: string[] | null = null;
  const conGeometria = elementos.some((e) => e.some((p) => p.length > 0));

  if (!conGeometria) {
    lineas.push("La capa no trae geometría que el sistema pueda medir.");
  } else if (!sistema) {
    lineas.push(
      `Sistema de coordenadas: desconocido, ${capa.prj ? "el archivo .prj no se reconoce" : "falta el archivo .prj"}. ` +
        "No se puede ubicar la capa ni medirla. No supongas su ubicación ni su área.",
    );
  } else {
    const enGrados = elementos.map((e) => e.map((parte) => parte.map(sistema.aGrados)));
    const l = limites(enGrados);
    // Con holgura: hay archivos con longitudes como 180,00000000000006.
    const dentro = (valor: number, tope: number) => Number.isFinite(valor) && Math.abs(valor) <= tope + 1e-6;
    const validas = dentro(l.oeste, 180) && dentro(l.este, 180) && dentro(l.sur, 90) && dentro(l.norte, 90);
    lineas.push(`Sistema de coordenadas: ${sistema.nombre}`);
    if (!validas) {
      lineas.push("Las coordenadas no corresponden a ese sistema. No se puede ubicar la capa ni medirla. No supongas su ubicación ni su área.");
    } else {
      if (forma === "polígono") {
        const areas = enGrados.map(areaGeodesica);
        const total = areas.reduce((a, b) => a + b, 0);
        lineas.push(`Área total sobre el terreno: ${hectareas(total)} (${cifra(total)} m²)`);
        if (sistema.metros) {
          const plana = elementos.reduce((a, e) => a + areaPlana(e), 0) * sistema.metros ** 2;
          lineas.push(`Área total en el plano del sistema de coordenadas, la que suelen mostrar ArcGIS y QGIS: ${hectareas(plana)}`);
        }
        if (elementos.length > 1) lineas.push("El área total suma todos los polígonos. Si se superponen, la zona común se cuenta más de una vez.");
        medidas = areas.map(hectareas);
      } else if (forma === "línea") {
        const largos = enGrados.map(longitudGeodesica);
        lineas.push(`Longitud total: ${cifra(largos.reduce((a, b) => a + b, 0) / 1000, 3)} km`);
        medidas = largos.map((m) => `${cifra(m / 1000, 3)} km`);
      } else {
        medidas = enGrados.map((e) => (e[0]?.length === 1 ? coordenada(...e[0][0]!) : `${e[0]?.length ?? 0} puntos`));
      }
      lineas.push(
        `Centro del recuadro que la contiene: ${coordenada((l.oeste + l.este) / 2, (l.sur + l.norte) / 2)}`,
        `Límites: latitud de ${l.sur.toFixed(6)} a ${l.norte.toFixed(6)}, longitud de ${l.oeste.toFixed(6)} a ${l.este.toFixed(6)}`,
      );
      if (!sistema.datumActual) {
        lineas.push("El datum de la capa no es MAGNA-SIRGAS ni WGS 84. La ubicación es aproximada y puede estar corrida cientos de metros.");
      }
      if (!enColombia(l.oeste, l.sur) || !enColombia(l.este, l.norte)) {
        lineas.push("La capa queda total o parcialmente fuera de Colombia. Es posible que el archivo .prj no sea el correcto. Hay que verificarlo.");
      }
    }
  }

  if (!tabla) {
    lineas.push("Atributos: no disponibles, falta el archivo .dbf.");
  }
  const columnas = [...(medidas ? [forma === "polígono" ? "Área calculada" : forma === "línea" ? "Longitud calculada" : "Ubicación"] : []), ...(tabla?.columnas ?? [])];
  const total = Math.max(elementos.length, tabla?.total ?? 0);
  if (columnas.length > 0 && total > 0) {
    const mostradas = Math.min(total, MAX_ELEMENTOS);
    lineas.push(
      "",
      total > mostradas
        ? `Tabla de atributos (primeros ${mostradas} de ${cifra(total)} elementos, no supongas el contenido de los demás):`
        : "Tabla de atributos:",
      `| N.º | ${columnas.map(celda).join(" | ")} |`,
    );
    for (let i = 0; i < mostradas; i++) {
      const fila = tabla ? (tabla.filas[i] ?? tabla.columnas.map(() => "")) : [];
      lineas.push(`| ${i + 1} | ${[...(medidas ? [medidas[i] ?? ""] : []), ...fila].map(celda).join(" | ")} |`);
    }
  }
  return lineas.join("\n");
}

/** Texto del .zip de una o varias capas. Lanza si no trae ningún .shp o está dañado. */
export async function textoDeShapefile(contenido: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(contenido);
  const rutas = Object.keys(zip.files).filter((r) => !zip.files[r]!.dir);
  const textos: string[] = [];
  for (const ruta of rutas) {
    const pieza = piezaDeCapa(ruta);
    if (pieza?.extension !== "shp") continue;
    const hermana = (extension: string) => {
      const encontrada = rutas.find((r) => {
        const otra = piezaDeCapa(r);
        return otra?.extension === extension && otra.capa.toLowerCase() === pieza.capa.toLowerCase();
      });
      return encontrada ? zip.file(encontrada) : null;
    };
    textos.push(
      resumirCapa({
        nombre: pieza.capa.split("/").at(-1)!,
        shp: await zip.file(ruta)!.async("uint8array"),
        dbf: (await hermana("dbf")?.async("uint8array")) ?? null,
        prj: (await hermana("prj")?.async("string")) ?? null,
        cpg: (await hermana("cpg")?.async("string")) ?? null,
      }),
    );
  }
  if (textos.length === 0) throw new Error("El .zip no trae ningún .shp");
  return textos.join("\n\n");
}
