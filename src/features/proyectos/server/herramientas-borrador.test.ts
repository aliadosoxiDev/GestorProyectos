import "server-only";
import { beforeEach, expect, it, vi } from "vitest";
import type { FuenteBorrador } from "./archivos-borrador";
import { herramientasBorrador, inventarioBorrador } from "./herramientas-borrador";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("@/features/expediente/data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn(async () => []) }));
vi.mock("@/features/expediente/data/tramo-de-texto", () => ({ tramoDeTexto: vi.fn(async () => null) }));
vi.mock("@/features/expediente/server/indexar-texto", () => ({ indexarVersion: vi.fn(async () => 1) }));

const opciones = { toolCallId: "borrador", messages: [], context: {} };
const tabla = "Seguimiento de sedes\n\n| Municipio | Sede | Habitable |\n| --- | --- | --- |\n| APÍA | Sede A | SI |\n| APÍA | Sede B | NO |\n| BALBOA | Sede C | SI |\n";

const descargas = vi.fn();
const fuente = (nombre: string, contenido: string | Error, mimeType = "text/plain"): FuenteBorrador => ({
  nombre, mimeType,
  descargar: async () => {
    descargas(nombre);
    if (contenido instanceof Error) throw contenido;
    return new TextEncoder().encode(contenido);
  },
});

beforeEach(() => {
  descargas.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const seguimiento = "SEGUIMIENTO UNGRD/Seguimiento_UNGRD_Sedes.txt";

it("encuentra un archivo por palabras en otro orden sin descargar nada", async () => {
  const h = herramientasBorrador([fuente("Carta.txt", "hola"), fuente(seguimiento, tabla)]);
  const r = await h.buscarArchivos.execute!({ palabras: "excel de sedes seguimiento UNGRD" }, opciones);
  expect(r).toMatchObject({ archivos: [seguimiento] });
  expect(descargas).not.toHaveBeenCalled();
});

it("cuenta filas de un archivo del borrador y lo descarga una sola vez", async () => {
  const h = herramientasBorrador([fuente("Carta.txt", "hola"), fuente(seguimiento, tabla)]);
  const pedido = { documentos: "Seguimiento_UNGRD_Sedes", encabezado: "Municipio" };
  expect(await h.leerTablasExpediente.execute!(pedido, opciones)).toMatchObject({ documentos: [{ documento: seguimiento }] });
  const r = await h.calcularTablasExpediente.execute!({ ...pedido, donde: [{ columna: "Habitable", contiene: "SI" }] }, opciones);
  expect(r).toMatchObject({ documentos: [{ documento: seguimiento, tablas: [{ filas: 2 }] }] });
  expect(descargas.mock.calls).toEqual([[seguimiento]]);
});

it("muestra los encabezados de las otras hojas aunque no coincidan con lo pedido", async () => {
  const libro = "## Hoja: Resumen\nMunicipio | Sedes | Total\nAPÍA | 2 | 2\nBALBOA | 1 | 1\n\n## Hoja: Hoja1\nMUNICIPIO | SEDE | Habitabilidad\nAPÍA | Sede A | Verde\nBALBOA | Sede C | Rojo\n";
  const r = await herramientasBorrador([fuente("Libro.txt", libro)]).leerTablasExpediente.execute!({ documentos: "Libro", encabezado: "Sedes" }, opciones);
  expect(JSON.stringify((r as { encabezadosDelArchivo?: unknown }).encabezadosDelArchivo)).toContain("Habitabilidad");
});

it("busca y lee dentro de un archivo", async () => {
  const h = herramientasBorrador([fuente("Informe.txt", `${"relleno ".repeat(500)}La matrícula rural es de 420 niños.`)]);
  expect(await h.buscarEnExpediente.execute!({ documento: "informe", consulta: "matrícula rural" }, opciones))
    .toMatchObject({ resultados: [expect.objectContaining({ titulo: "Informe.txt" })] });
  expect(await h.leerDocumentoExpediente.execute!({ documento: "informe", desdeTexto: "La matrícula" }, opciones))
    .toMatchObject({ documento: "Informe.txt", texto: expect.stringContaining("420 niños") });
});

it("dice que un archivo no se pudo leer en vez de negar que existe", async () => {
  const h = herramientasBorrador([fuente("Roto.txt", new Error("403"))]);
  expect(await h.leerDocumentoExpediente.execute!({ documento: "Roto.txt" }, opciones)).toMatchObject({ documento: "Roto.txt", error: expect.stringContaining("No se pudo leer") });
  expect(await h.leerTablasExpediente.execute!({ documentos: "Roto.txt", encabezado: "Municipio" }, opciones))
    .toMatchObject({ documentosSinTexto: expect.stringContaining("Roto.txt") });
});

it("no descarga una serie entera: nombra los que faltan", async () => {
  const h = herramientasBorrador(Array.from({ length: 10 }, (_, i) => fuente(`Encuesta ${i}.txt`, `${tabla}\nEncuesta ${i}`)));
  const r = await h.leerTablasExpediente.execute!({ documentos: "Encuesta", encabezado: "Municipio" }, opciones);
  expect(descargas).toHaveBeenCalledTimes(8);
  expect(r).toMatchObject({ pendientes: ["Encuesta 8.txt", "Encuesta 9.txt"] });
});

it("distingue dos archivos con el mismo nombre", async () => {
  const fuentes = [fuente("Anexo.txt", "primero"), fuente("Anexo.txt", "segundo")];
  expect(inventarioBorrador(fuentes)).toContain("- Anexo.txt [2]");
  expect(await herramientasBorrador(fuentes).leerDocumentoExpediente.execute!({ documento: "Anexo.txt [2]" }, opciones)).toMatchObject({ texto: "segundo" });
});

it("el inventario marca lo leído al inicio y dice cuántos archivos no caben", () => {
  const texto = inventarioBorrador([fuente("Ficha MGA.pdf", "", "application/pdf"), ...Array.from({ length: 310 }, (_, i) => fuente(`Dato ${i}.txt`, ""))]);
  expect(texto).toContain("- Ficha MGA.pdf (inicio leído)");
  expect(texto).toContain("- Dato 200.txt\n");
  expect(texto).toContain("Y 11 archivos más");
});
