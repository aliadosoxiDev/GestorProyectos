import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { departamentoConsultable, municipioConsultable } from "../src/lib/territorio";

/**
 * Convierte el catálogo del Acuerdo Marco de Precios Dotaciones Escolares III
 * de Colombia Compra Eficiente y su Anexo 3 (regiones y zonas de entrega) en
 * `contenido/acuerdos-marco/dotaciones-escolares-iii.json`, que consulta el
 * presupuestador. Cuando Colombia Compra publique otra versión del catálogo,
 * actualiza CATALOGO y ACTUALIZACION y vuelve a correrlo.
 *
 * Uso: pnpm acuerdos:actualizar [carpeta con catalogo.xlsx y anexo3.xlsx]
 */

const BASE = "https://www.colombiacompra.gov.co/wp-content/uploads/2024/06/";
const CATALOGO = BASE + "007.-catalogo-_dotacion_escolar_iii_gen_v7_0.xlsx";
const ANEXO_ZONAS = BASE + "anexo_3-regiones_y_zonas_de_entrega.xlsx";
/** Fecha de la última actualización de precios por IPC y TRM (comunicado del 16 de febrero de 2026). */
const ACTUALIZACION = "2026-02-04";
const SALIDA = "contenido/acuerdos-marco/dotaciones-escolares-iii.json";

/** Nombres del Anexo 3 que la DIVIPOLA escribe distinto. Varios llegan con la ü o la ñ mal codificadas. */
const DEPARTAMENTOS_ANEXO: Record<string, string> = { "N. DE SANTANDER": "Norte de Santander", "BOGOTA": "Bogotá, D.C." };
const MUNICIPIOS_ANEXO: Record<string, Record<string, string>> = {
  "Antioquia": { "PEÐOL": "Peñol" },
  "Bogotá, D.C.": { "BOGOTA D.C": "Bogotá, D.C.", "BOGOTA": "Bogotá, D.C." },
  "Boyacá": { "GUCAN": "Güicán de la Sierra", "TOGsI": "Togüí" },
  "Nariño": { "CHACHAGsI": "Chachagüí", "MAGsI": "Magüí" },
  "Santander": { "GsEPSA": "Güepsa" },
};
/** Antiguos corregimientos que ya no están en la DIVIPOLA. */
const FUERA_DE_DIVIPOLA = new Set(["Guainía: MAPIRIPANA"]);

const limpiar = (v: unknown) => String(v ?? "").replace(/[ "]/g, " ").replace(/\s+/g, " ").trim();

async function descargar(url: string, carpeta: string | undefined, nombre: string) {
  if (carpeta) return readFile(join(carpeta, nombre));
  const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`${url} respondió HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

function filas(libro: XLSX.WorkBook, hoja: string) {
  const nombre = libro.SheetNames.find((n) => n.trim() === hoja);
  if (!nombre) throw new Error(`Falta la hoja ${hoja}`);
  return XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[nombre], { header: 1, defval: null });
}

function departamentoDivipola(escrito: string) {
  const nombre = DEPARTAMENTOS_ANEXO[escrito] ?? departamentoConsultable(escrito).nombre;
  if (!nombre) throw new Error(`Departamento del Anexo 3 sin equivalente en la DIVIPOLA: ${escrito}`);
  return nombre;
}

/** Departamento → región propia (1 a 7) y municipio → [zona en su región, zona en la Región 8 Nacional]. */
function leerZonas(datos: Buffer) {
  const libro = XLSX.read(datos);
  const regiones: Record<string, number> = {};
  const zonas: Record<string, Record<string, [number | null, number | null]>> = {};
  const sinDivipola = new Set<string>();
  for (let region = 1; region <= 8; region++) {
    const [encabezado, ...resto] = filas(libro, `REGIÓN ${region}`);
    if (limpiar(encabezado?.[0]) !== "Nombre Departamento" || limpiar(encabezado?.[3]) !== "Zona") {
      throw new Error(`Cambió el encabezado de la hoja REGIÓN ${region}`);
    }
    for (const fila of resto) {
      const escrito = limpiar(fila[0]);
      if (!escrito) continue;
      const departamento = departamentoDivipola(escrito);
      const zona = Number(fila[3]);
      if (![1, 2, 3].includes(zona)) throw new Error(`Zona inválida para ${escrito} ${limpiar(fila[2])}`);
      if (region < 8) {
        if (regiones[departamento] && regiones[departamento] !== region) throw new Error(`${departamento} está en dos regiones`);
        regiones[departamento] = region;
      }
      const anexo = limpiar(fila[2]);
      let municipio: string | null = MUNICIPIOS_ANEXO[departamento]?.[anexo] ?? null;
      if (!municipio) {
        try {
          municipio = municipioConsultable(anexo, departamento).nombre;
        } catch {
          municipio = null;
        }
      }
      if (!municipio) {
        if (!FUERA_DE_DIVIPOLA.has(`${departamento}: ${anexo}`)) sinDivipola.add(`${departamento}: ${anexo}`);
        continue;
      }
      const par = (zonas[departamento] ??= {})[municipio] ??= [null, null];
      const i = region < 8 ? 0 : 1;
      if (par[i] !== null && par[i] !== zona) throw new Error(`${municipio} (${departamento}) tiene dos zonas en la hoja REGIÓN ${region}`);
      par[i] = zona;
    }
  }
  return { regiones, zonas, sinDivipola: [...sinDivipola] };
}

type Item = {
  codigo: string;
  nombre: string;
  segmento: string;
  nivel: string;
  detalle: string;
  /** Región del catálogo → zona → [índice del proveedor, precio] de quienes ofertan, de menor a mayor precio. */
  precios: Record<string, Record<string, [number, number][]>>;
};

function leerCatalogo(datos: Buffer) {
  const libro = XLSX.read(datos);
  const [encabezado, ...resto] = filas(libro, libro.SheetNames[0]);
  const esperado = ["LLAVE", "Segmento", "Articulo", "Región", "Item", "Detalle", "Unidad", "Zona"];
  if (esperado.some((c, i) => limpiar(encabezado[i]) !== c)) throw new Error("Cambió el encabezado del catálogo");
  const proveedores = encabezado.slice(esperado.length).map(limpiar);
  const items = new Map<string, Item>();
  for (const fila of resto) {
    if (!limpiar(fila[0])) continue;
    const coincidencia = limpiar(fila[4]).match(/^(\d{3})\s*(.+)$/);
    if (!coincidencia) throw new Error(`Ítem sin código: ${limpiar(fila[4])}`);
    const [, codigo, nombre] = coincidencia;
    const region = limpiar(fila[3]);
    const zona = limpiar(fila[7]).match(/^Zona ([123])$/)?.[1];
    if (!region || !zona) throw new Error(`Región o zona inválida en ${limpiar(fila[0])}`);
    const item = items.get(codigo) ?? {
      codigo, nombre, segmento: limpiar(fila[1]), nivel: limpiar(fila[2]), detalle: limpiar(fila[5]), precios: {},
    };
    items.set(codigo, item);
    const valores = proveedores.flatMap((_, i) => {
      const v = fila[esperado.length + i];
      if (v == null || v === 0) return [];
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`Precio inválido en ${limpiar(fila[0])}`);
      // Con decimales, como los usa el simulador: redondeados, su total no cuadra al multiplicar por la cantidad.
      return [[i, Math.round(v * 1e4) / 1e4] as [number, number]];
    });
    if (!valores.length) continue;
    const porZona = item.precios[region] ??= {};
    if (porZona[zona]) throw new Error(`Fila repetida: ${limpiar(fila[0])}`);
    porZona[zona] = valores.sort((a, b) => a[1] - b[1]);
  }
  return { proveedores, items: [...items.values()].filter((i) => Object.keys(i.precios).length) };
}

async function actualizar() {
  const carpeta = process.argv[2];
  const zonas = leerZonas(await descargar(ANEXO_ZONAS, carpeta, "anexo3.xlsx"));
  if (zonas.sinDivipola.length) {
    throw new Error(`Municipios del Anexo 3 sin equivalente en la DIVIPOLA. Agrégalos a MUNICIPIOS_ANEXO:\n${zonas.sinDivipola.join("\n")}`);
  }
  const { proveedores, items } = leerCatalogo(await descargar(CATALOGO, carpeta, "catalogo.xlsx"));
  const resultado = {
    nombre: "Acuerdo Marco de Precios Dotaciones Escolares III",
    codigo: "CCE-SNG-AMP-001-2024",
    minisitio: "https://www.colombiacompra.gov.co/archivos/portfolio-item/dotaciones-escolares-iii",
    catalogo: CATALOGO,
    anexoZonas: ANEXO_ZONAS,
    actualizacion: ACTUALIZACION,
    vigenciaOrdenes: "2027-07-16",
    proveedores,
    regiones: zonas.regiones,
    zonas: zonas.zonas,
    items,
  };
  await mkdir("contenido/acuerdos-marco", { recursive: true });
  await writeFile(SALIDA, JSON.stringify(resultado) + "\n");
  const municipios = Object.values(zonas.zonas).reduce((n, d) => n + Object.keys(d).length, 0);
  console.log(`${items.length} ítems, ${proveedores.length} proveedores, ${municipios} municipios con zona`);
}

void actualizar();
