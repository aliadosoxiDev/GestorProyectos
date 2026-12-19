import { writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import * as XLSX from "xlsx";

/**
 * Convierte el catálogo de productos de la MGA que publica el DNP (Excel) en
 * `contenido/catalogo-dnp.json`, que `pnpm db:seed` carga en
 * `catalogo_productos_dnp` y `catalogo_indicadores_dnp`.
 *
 * El Excel se descarga a mano desde la página de catálogos del DNP. Trae una
 * fila por indicador de producto: el producto se repite en cada uno. Se toman
 * la hoja "Catálogo de productos" y la fecha de descarga de "Instrucciones de
 * uso", que es la versión del catálogo. Se dejan fuera los ODS y la EDT.
 *
 * Uso: pnpm catalogo-dnp:actualizar [ruta del Excel, por defecto ~/Downloads/CATALOGO_DE_PRODUCTOS.xlsx]
 */

const HOJA = "Catálogo de Productos";
const COLUMNAS = [
  "Sector",
  "Nombre del Sector",
  "Código del Programa",
  "Nombre del Programa",
  "Código del Producto",
  "Producto",
  "Descripción",
  "Medido a través de",
  "Código del Indicador de Producto",
  "Indicador de Producto",
  "Unidad de medida",
  "Indicador Principal",
  "Objetivos de Desarrollo Sostenible - ODS",
  "Meta ODS",
  "Es Nacional",
  "Es Territorial",
  "Tipología General",
  "Tipología D",
  "Tipología E",
  "Tipología A",
  "Tipología B",
  "Tipología C",
] as const;
/** Tipologías de la MGA por columna: General, D y E son del SUIFP; A, B y C de la PIIP. */
const TIPOLOGIAS = { 16: "general", 17: "D", 18: "E", 19: "A", 20: "B", 21: "C" } as const;

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

type Celda = string | null;

const limpio = (v: Celda) => (v ?? "").replace(/\s+/g, " ").trim();
const siNo = (v: Celda, donde: string): boolean => {
  const t = limpio(v);
  if (t === "Sí") return true;
  if (t === "No") return false;
  throw new Error(`Se esperaba Sí o No en ${donde} y dice "${t}"`);
};

/** "Fecha de descarga del catálogo de productos: 14 de abril del 2025" a 2025-04-14. */
function versionDe(libro: XLSX.WorkBook): string {
  const hoja = libro.Sheets["Instrucciones de uso"];
  const texto = limpio(hoja?.A1?.v ?? null);
  const m = /(\d{1,2}) de (\p{L}+) del? (\d{4})/u.exec(texto);
  const mes = m ? MESES.indexOf(m[2].toLowerCase()) + 1 : 0;
  if (!m || mes === 0) throw new Error(`No se encontró la fecha de descarga en "Instrucciones de uso": "${texto}"`);
  return `${m[3]}-${String(mes).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

async function main() {
  const ruta = process.argv[2] ?? join(homedir(), "Downloads", "CATALOGO_DE_PRODUCTOS.xlsx");
  const libro = XLSX.readFile(ruta);
  const version = versionDe(libro);
  const hoja = libro.Sheets[HOJA];
  if (!hoja) throw new Error(`El Excel no tiene la hoja "${HOJA}"`);

  const filas = XLSX.utils.sheet_to_json<Celda[]>(hoja, { header: 1, defval: null, raw: false });
  const titulos = (filas[2] ?? []).map(limpio);
  COLUMNAS.forEach((c, i) => {
    if (titulos[i] !== c) throw new Error(`La columna ${i + 1} debería ser "${c}" y es "${titulos[i]}": cambió el formato del catálogo`);
  });

  const productos = new Map<
    string,
    {
      codigo: string;
      sector: string;
      sectorNombre: string;
      programa: string;
      programaNombre: string;
      nombre: string;
      descripcion: string;
      medidoA: string;
      nacional: boolean;
      territorial: boolean;
      tipologias: string[];
    }
  >();
  const indicadores: { codigo: string; productoCodigo: string; nombre: string; unidad: string; principal: boolean }[] = [];

  for (const [n, f] of filas.slice(3).entries()) {
    const fila = n + 4;
    const codigo = limpio(f[4]);
    if (!codigo) continue;
    const indicador = limpio(f[8]);
    if (!/^\d{7}$/.test(codigo) || !/^\d{9}$/.test(indicador) || !indicador.startsWith(codigo)) {
      throw new Error(`Fila ${fila}: código de producto ${codigo} o de indicador ${indicador} fuera de formato`);
    }
    const producto = {
      codigo,
      sector: limpio(f[0]),
      sectorNombre: limpio(f[1]),
      programa: limpio(f[2]),
      programaNombre: limpio(f[3]),
      nombre: limpio(f[5]),
      descripcion: limpio(f[6]),
      medidoA: limpio(f[7]),
      nacional: siNo(f[14], `la fila ${fila}`),
      territorial: siNo(f[15], `la fila ${fila}`),
      tipologias: Object.entries(TIPOLOGIAS).flatMap(([col, t]) => (siNo(f[Number(col)], `la fila ${fila}`) ? [t] : [])),
    };
    const previo = productos.get(codigo);
    if (previo && (previo.nombre !== producto.nombre || previo.programa !== producto.programa)) {
      throw new Error(`Fila ${fila}: el producto ${codigo} aparece con otro nombre o programa`);
    }
    productos.set(codigo, previo ?? producto);
    indicadores.push({ codigo: indicador, productoCodigo: codigo, nombre: limpio(f[9]), unidad: limpio(f[10]), principal: siNo(f[11], `la fila ${fila}`) });
  }

  const repetidos = indicadores.length - new Set(indicadores.map((i) => i.codigo)).size;
  if (repetidos > 0) throw new Error(`Hay ${repetidos} códigos de indicador repetidos`);

  const salida = {
    _fuente: `Catálogo de productos de la MGA, DNP. Fecha de descarga ${version}. Hoja "${HOJA}".`,
    version,
    productos: [...productos.values()],
    indicadores,
  };
  const destino = join(process.cwd(), "contenido", "catalogo-dnp.json");
  await writeFile(destino, `${JSON.stringify(salida)}\n`);
  console.log(`✓ ${destino}: versión ${version}, ${salida.productos.length} productos y ${indicadores.length} indicadores`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
