import { readFile, readdir } from "node:fs/promises";
import { join, basename } from "node:path";
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { expect, it, vi } from "vitest";
import { parrafosDocx } from "@/lib/documentos/docx";
import { claveEncabezado } from "@/lib/libros";
import { type TablaAnexo } from "../domain/anexo";
import { consolidar } from "../domain/consolidar";
import { controlEnvio } from "../domain/control";
import { filasDelAnexo } from "../domain/cruce";
import { libroAnexo } from "./anexo-excel";

vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));

it("consolida menciones únicas y no convierte una mención en prueba de habitabilidad", () => {
  const tabla = {
    titulo: "Sedes", columnas: ["Municipio", "Código DANE sede", "Estado documental", "Habitabilidad", "Matrícula"],
    filas: [["Apía", "166045000023", "Localizado", "Habitable (Verde)", 13], ["APIA", "166045000024", "No localizado", null, 12]], avisos: [],
  };
  const datos = consolidar(tabla, [{ versionId: "v1", nombre: "visita.pdf", numero: 2, legible: true, codigos: ["166045000024", "166045000024", "111111111111"] }]);
  expect(datos.referencias).toEqual([["166045000024", "APIA", "visita.pdf", "2"]]);
  expect(datos.resumen).toEqual([["Apía", 2, 1, 0, 1, 0, 0, 0, 1, 25]]);
  const libro = XLSX.read(libroAnexo(tabla, datos), { type: "array" });
  expect(libro.SheetNames).toEqual(["Sedes", "Resumen", "Referencias"]);
  expect(libro.Sheets.Resumen.C6.v).toBe(0.5);
  expect(libro.Sheets.Referencias.C3.v).toBe("visita.pdf");
});

it("permite pendientes de firma y bloquea la omisión de los doce alcaldes", () => {
  const municipios = Array.from({ length: 12 }, (_, i) => "Municipio " + i);
  const ficha = { datos: [{ campo: "ID MGA", valor: "1897046", fuente: "MGA.pdf", ubicacion: "", versionId: null }], versiones: [], filasAnexo: 306, seleccion: { propuestas: [], aprobadas: [], exclusiones: "Solo aplican los fijos y los alcaldes." }, control: { municipios, departamental: true, errores: [] } };
  const revision = { clave: "v", hallazgos: [], error: false };
  const fijos = ["afectacion", "planeacion", "precios", "unico"].map(tipo => ({ tipo, ambito: "", pendientes: [{ texto: "Definir la opción", clase: "equipo" as const }, { texto: "Completar firma", clase: "entidad" as const }], descartado: false }));
  const alcaldes = municipios.map(ambito => ({ tipo: "alcalde", ambito, pendientes: [], descartado: false }));
  expect(controlEnvio([...fijos, ...alcaldes], { ...ficha, seleccion: undefined }, true, revision).bloqueos).toHaveLength(1);
  expect(controlEnvio(fijos, ficha, true, revision).bloqueos).toHaveLength(12);
  expect(controlEnvio([...fijos, ...alcaldes], ficha, true, revision)).toMatchObject({ bloqueos: [], pendientes: 4 });
  expect(controlEnvio([...fijos, ...alcaldes], ficha, false, revision).bloqueos).toHaveLength(1);
});

// Los archivos del proyecto permanecen fuera del repositorio. Admite la carpeta original o el ZIP generado.
const origen = process.env.CERTIFICADOS_RISARALDA;
it.skipIf(!origen)("contrasta el paquete de Risaralda con la distribución y los totales de referencia", async () => {
  const zip = origen!.endsWith(".zip") ? await JSZip.loadAsync(await readFile(origen!)) : null;
  const archivos = zip ? Object.keys(zip.files) : await readdir(origen!, { recursive: true });
  const leer = (ruta: string) => zip ? zip.file(ruta)!.async("nodebuffer") : readFile(join(origen!, ruta));
  const word = archivos.filter(a => a.endsWith(".docx"));
  const excel = archivos.filter(a => a.endsWith(".xlsx"));
  expect(excel).toHaveLength(1);
  expect(word).toHaveLength(24);
  const libro = XLSX.read(await leer(excel[0]), { type: "buffer" });
  const hoja = libro.Sheets.Sedes;
  const tabla = filasDelAnexo([{ nombre: "Sedes", filas: XLSX.utils.sheet_to_json(hoja, { header: 1 }) }])!;
  const anexo: TablaAnexo = { titulo: "Anexo A", columnas: tabla.columnas, filas: tabla.filas as TablaAnexo["filas"], avisos: [] };
  const datos = consolidar(anexo, []);
  expect(datos.errores).toEqual([]);
  expect(datos.totales).toEqual([306, 193, 44, 69, 0, 15, 41, 137, 30216]);
  expect(datos.resumen).toHaveLength(12);
  const resumen = XLSX.utils.sheet_to_json<string[]>(libro.Sheets.Resumen, { header: 1 });
  const regenerado = XLSX.read(libroAnexo(anexo), { type: "array" });
  const calculado = XLSX.utils.sheet_to_json<string[]>(regenerado.Sheets.Resumen, { header: 1 });
  for (const [municipio, ...valores] of datos.resumen) {
    const fila = resumen.find(f => f[0] === municipio)!;
    const nueva = calculado.find(f => f[0] === municipio)!;
    expect(nueva.slice(1)).toEqual(valores);
    expect(fila).toEqual(fila.length === 9 ? nueva.filter((_, i) => i !== 5) : nueva);
  }
  const textos = await Promise.all(word.map(async ruta => {
    const parrafos = await parrafosDocx(await leer(ruta));
    const texto = claveEncabezado(parrafos.map(p => p.texto).join(" "));
    expect(texto).toContain("1897046");
    expect(parrafos.some(p => p.enTabla)).toBe(true);
    return { nombre: claveEncabezado(basename(ruta)), texto };
  }));
  for (const [i, firma] of ["gobernador", "planeacion", "planeacion", "gobernador", "secretaria de educacion"].entries()) {
    const doc = textos.find(d => d.nombre.startsWith(`${i+1}.`))!;
    expect(doc.texto).toContain(firma);
    expect(doc.texto).toContain("306 sedes");
  }
  for (const [municipio, total] of datos.resumen) {
    const nombre = claveEncabezado(municipio);
    const doc = textos.find(d => d.nombre.startsWith("6.") && d.nombre.endsWith(nombre + ".docx"))!;
    expect(doc.texto).toContain("alcalde");
    expect(doc.texto).toContain(nombre);
    expect(doc.texto).toMatch(new RegExp(`\\b${total} sedes\\b`));
  }
  for (const nombre of ["mistrato", "pueblo rico", "marsella"]) {
    const doc = textos.find(d => d.nombre.startsWith("7.") && d.nombre.endsWith(nombre + ".docx"))!;
    expect(doc.texto).toContain("autoridad");
    expect(doc.texto).toContain("planeacion");
  }
  for (const tema of ["equipos", "muebles", "gerencia", "interventoria"]) {
    const doc = textos.find(d => d.nombre.startsWith("8.") && d.nombre.includes(tema))!;
    expect(doc.texto).toContain(tema);
    expect(doc.texto).toContain("cotizacion");
  }
});

it("distingue coincidencias de nombre, duplicados y coordenadas faltantes", () => {
  const tabla = { titulo: "Anexo", columnas: ["Código DANE sede", "Municipio", "Soporte principal", "Georreferenciación"],
    filas: [["166045000023", "Apía", "D0304: visita", 0]], avisos: [] };
  const pdf = { nombre: "D0304.pdf", versionId: "v", numero: 1, codigos: [], legible: true };
  const datos = consolidar(tabla, [pdf]);
  expect(datos.referencias).toEqual([]);
  expect(datos.enlaces[0][3]).toBe(pdf.nombre);
  expect(datos.avisos.join(" ")).toContain("coordenadas");
  expect(datos.fuentes).toEqual(["v"]);
  expect(consolidar(tabla, [pdf, { ...pdf, nombre: "D0304 (2).pdf" }]).enlaces[0][3]).toBe("Nombre ambiguo");
});
