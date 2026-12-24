import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { expect, it } from "vitest";
import * as XLSX from "xlsx";
import { cotizarSimulador } from "@/lib/ai/herramientas/simulador-acuerdo-marco";
import { camposVacios, llenarSimulador, SimuladorDistintoError, type DatosSimulador } from "./llenar-simulador";

/** La versión 15 del simulador sin macros ni imágenes, con tres ítems y los municipios de Risaralda. */
const plantilla = new Uint8Array(readFileSync("test/fixtures/simulador-dotaciones-reducido.xlsm"));
const lineas = [{ codigo: "101", cantidad: 7 }, { codigo: "102", cantidad: 16 }];
const datos: DatosSimulador = {
  entidad: "Gobernación & Cía", telefono: "3000000000", fechaInicio: "2027-02-01", instalada: true,
  direcciones: ["Sede A", "Sede B"], gravamenes: [{ nombre: "Pro cultura", porcentaje: 0.02 }, { nombre: "Pro adulto mayor", porcentaje: 0.03 }],
};
const cotizar = () => cotizarSimulador([{ municipio: "Apía", lineas }, { municipio: "Santa Rosa de Cabal", lineas }], 0.05)[0].cotizaciones.find((c) => c.region === "Región 8 - Nacional")!;

it("agrega un bloque por entrega y corre los gravámenes", async () => {
  const { bytes, version } = await llenarSimulador(plantilla, cotizar(), datos);
  expect(version).toBe("Versión: 15");
  const hoja = XLSX.read(bytes, { sheets: ["SolCotizacion"] }).Sheets.SolCotizacion;
  const v = (ref: string) => hoja[ref]?.v;
  expect([v("C6"), v("K10"), v("C18"), v("G18")]).toEqual(["Gobernación & Cía", 3000000000, "1. Mobiliario Escolar", "Región 8 - Nacional"]);
  expect([v("A24"), v("C24"), v("F24"), v("J24"), v("M24")]).toEqual(["Dirección de entrega", "Sede A", "Zona 2", "RISARALDA", "APIA"]);
  expect([v("A29"), v("C29"), v("K29"), v("A30"), v("C30"), v("K30")]).toEqual([1, "101Aulas de Primaria", 7, 2, "102Aulas de Secundaria", 16]);
  // El segundo bloque empieza tras una fila en blanco.
  expect([v("A31"), v("A32"), v("F32"), v("M32"), v("A36"), v("K38")]).toEqual([undefined, "Dirección de entrega", "Zona 1", "SANTA ROSA DE CABAL", "No.", 16]);
  // 16 aulas en zona 2 son 80 días, y en zona 1, 70.
  expect(v("E27") - v("C14")).toBe(80);
  expect(v("E35") - v("C14")).toBe(70);
  expect([v("A42"), v("A44"), v("B46"), v("F47"), v("D48")]).toEqual(["Gravámenes adicionales*", "Gravámenes adicionales (estampillas)", "Pro cultura", 0.03, "Total porcentaje:"]);
  expect(hoja.F48.f).toBe("SUM(F46:F47)");
});

it("llena el resumen con los totales de cada entrega, el proveedor y el total", async () => {
  const cotizacion = cotizar();
  const { bytes } = await llenarSimulador(plantilla, cotizacion, datos);
  const hoja = XLSX.read(bytes, { sheets: ["ResumenCotizacion"] }).Sheets.ResumenCotizacion;
  const v = (ref: string) => hoja[ref]?.v;
  const [linea] = cotizacion.entregas[0].lineas;
  expect([v("C22"), v("K27"), v("O27"), v("R27"), v("U27")]).toEqual(["Sede A", 7, linea.precio, linea.precioMaximo, linea.valor]);
  // El IVA y el total de la primera entrega quedan junto a las primeras filas de la segunda.
  expect([v("T29"), v("T30"), v("A30"), v("T31"), v("A31")]).toEqual(["Sub Total", "IVA", "Dirección de entrega", "Valor Total", expect.stringContaining("Horario")]);
  expect(v("U29")).toBeCloseTo(cotizacion.entregas[0].lineas.reduce((t, l) => t + l.valor, 0), 2);
  expect(v("U29") + v("U37")).toBeCloseTo(cotizacion.subtotal, 2);
  expect([v("H38"), v("K38"), v("H39"), v("K39")]).toEqual(["Proveedor de menor total", cotizacion.proveedor, "Total de todas las entregas", cotizacion.total]);
  // «Generar» busca este título y borra hasta dos filas antes.
  expect(v("A41")).toBe("Gravámenes adicionales (estampillas)");
  expect(hoja.R27.f).toBe("ROUND(O27/(1-F$45),2)");
  expect(hoja.F45.f).toBe("SUM(F43:F44)");
});

it("deja las listas desplegables en el segmento y la región cotizados", async () => {
  const { bytes } = await llenarSimulador(plantilla, cotizar(), datos);
  const hoja = XLSX.read(bytes, { sheets: ["L3"] }).Sheets.L3;
  const items = Object.keys(hoja).filter((ref) => /^AW\d+$/.test(ref) && hoja[ref].v !== undefined).map((ref) => hoja[ref].v);
  expect(items).toEqual(["Item", "101Aulas de Primaria", "102Aulas de Secundaria"]);
  expect([hoja.AI5.v, hoja.AT5.v, hoja.AZ5.v]).toEqual(["AMBIENTE", "1. Mobiliario Escolar", "Región 8 - Nacional"]);
});

it("deja un XML que Excel acepta: filas en orden, uniones sin repetir y listas en cada bloque", async () => {
  const zip = await JSZip.loadAsync((await llenarSimulador(plantilla, cotizar(), datos)).bytes);
  const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const filas = [...xml.matchAll(/<row\b[^>]*?\br="(\d+)"/g)].map((m) => Number(m[1]));
  expect(filas).toEqual([...new Set(filas)].sort((a, b) => a - b));
  const uniones = [...xml.matchAll(/<mergeCell ref="([^"]+)"/g)].map((m) => m[1]);
  expect(new Set(uniones).size).toBe(uniones.length);
  expect(uniones).toEqual(expect.arrayContaining(["A24:B24", "A32:B32", "D30:J30", "D38:J38", "A42:N42", "B47:E47"]));
  expect(xml).toContain('sqref="F24:G24 F32:G32"');
  expect(xml).toContain("<xm:sqref>C29 C30 C37 C38</xm:sqref>");
  expect(zip.file("xl/calcChain.xml")).toBeNull();
  expect(await zip.file("[Content_Types].xml")!.async("string")).not.toContain("calcChain");
});

it("no llena un simulador con otros precios ni uno ya usado", async () => {
  const otra = cotizar();
  otra.entregas[0].lineas[0].precio += 1;
  await expect(llenarSimulador(plantilla, otra, datos)).rejects.toThrow(SimuladorDistintoError);
  const { bytes } = await llenarSimulador(plantilla, cotizar(), datos);
  await expect(llenarSimulador(bytes, cotizar(), datos)).rejects.toThrow(SimuladorDistintoError);
});

it("dice qué campos obligatorios faltan", () => {
  expect(camposVacios({ direcciones: [undefined], gravamenes: [] })).toHaveLength(11);
  expect(camposVacios(datos)).not.toContain("nombre de la entidad");
});
