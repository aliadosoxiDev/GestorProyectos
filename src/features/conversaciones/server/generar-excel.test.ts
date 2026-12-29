import { generateText } from "ai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { paginaHtmlLibro } from "@/lib/documentos/vista-xlsx";
import { descargarDocumento, subirArchivo } from "@/lib/storage";
import { archivoHugo } from "../documentos";
import { documentosDelTurno } from "./generar-documento";
import type { LibroGuardado } from "./generar-excel";

vi.mock("@/lib/storage", () => ({ subirArchivo: vi.fn(), descargarDocumento: vi.fn(), crearUrlDeDescarga: vi.fn() }));
vi.mock("../data/listar-imagenes-expediente", () => ({ listarImagenesExpediente: vi.fn().mockResolvedValue([]) }));
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), generateText: vi.fn() }));
vi.mock("@/lib/ai/models", () => ({ modelo: vi.fn(), muestreoDeterminista: () => ({}), modeloVision: vi.fn() }));
vi.mock("@/env", () => ({ env: { LATEX_URL: "http://localhost:8891", LATEX_TOKEN: "prueba" } }));

const PROYECTO = "6f1c2a4e-8b3d-4c5e-9f7a-1b2c3d4e5f60";
const contexto = { toolCallId: "1", messages: [], context: {} };
const guardado = new Map<string, Uint8Array>();

const cotizacion: LibroGuardado = {
  para: "externo",
  titulo: "Cotización de equipos",
  hojas: [
    {
      nombre: "Cotización: equipos/2026",
      instrucciones: ["Llene solo las celdas amarillas."],
      columnas: [
        { titulo: "Ítem", tipo: "texto" },
        { titulo: "Cantidad", tipo: "numero" },
        { titulo: "Valor unitario", tipo: "pesos", llenar: true },
        { titulo: "Total", tipo: "pesos", formula: "{Cantidad} * {Valor unitario}", sumar: true },
      ],
      filas: [["Portátil & cargador", "885", "2450000", ""], ["Tableta", "223", "", ""]],
    },
  ],
  fuentes: ["DOCUMENTO TECNICO.pdf, pág. 82"],
};

beforeEach(() => {
  guardado.clear();
  vi.mocked(subirArchivo).mockImplementation(async (ruta, bytes) => void guardado.set(ruta, bytes));
  vi.mocked(descargarDocumento).mockImplementation(async (ruta) => new Uint8Array(guardado.get(ruta)!));
});

const generar = async (libro: LibroGuardado) => {
  const turno = documentosDelTurno({ proyectoId: PROYECTO });
  const salida = (await turno.generarExcel.execute!(libro, contexto)) as { archivos: unknown[]; error?: string };
  const archivo = salida.archivos[0] ? archivoHugo.parse(salida.archivos[0]).archivo : null;
  return { turno, salida, archivo, bytes: archivo ? guardado.get(`${PROYECTO}/generados/${archivo}`)! : null };
};

describe("generarExcel", () => {
  it("entrega un libro con fórmulas y valores, celdas para llenar y la descarga", async () => {
    const { turno, archivo, bytes } = await generar(cotizacion);
    const libro = XLSX.read(bytes!, { type: "array" });
    // Lo recibe un proveedor: la hoja de fuentes no va.
    expect(libro.SheetNames).toEqual(["Cotización equipos 2026"]);
    const hoja = libro.Sheets[libro.SheetNames[0]];
    expect(hoja.A5.v).toBe("Portátil & cargador");
    expect(hoja.D5).toMatchObject({ v: 885 * 2450000, f: expect.stringContaining("B5*C5") });
    expect(hoja.D7).toMatchObject({ v: 885 * 2450000, f: expect.stringContaining("SUM(D5:D6)") });
    expect(turno.conDescargas("Listo.")).toContain(`/api/documentos-hugo/${PROYECTO}/${archivo}`);
    expect(await paginaHtmlLibro(bytes!, { titulo: "x" })).toContain("Llene solo las celdas amarillas.");
  });

  it("repone las tildes que Hugo no escribió, y la fórmula sigue a su columna", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(generateText).mockImplementationOnce(async ({ prompt }) => ({
      output: { textos: JSON.parse(prompt as string).map(({ n, texto }: { n: number; texto: string }) => ({ n, texto: texto.replace("cotizacion", "cotización").replace("Disenios", "Diseños").replace("Codigo", "Código") })) },
    }) as never);
    const { bytes, salida } = await generar({
      para: "externo",
      titulo: "Cuadro de cotizacion",
      hojas: [{
        nombre: "Cuadro",
        columnas: [{ titulo: "Codigo", tipo: "texto" }, { titulo: "Disenios", tipo: "numero" }, { titulo: "Doble", tipo: "numero", formula: "{Disenios} * 2" }],
        filas: [["A1", "3", ""]],
      }],
    });
    expect(salida.error).toBeUndefined();
    const hoja = XLSX.read(bytes!, { type: "array" }).Sheets.Cuadro;
    const celdas = Object.values(hoja).flatMap((c) => (c && typeof c === "object" && "v" in c ? [c.v] : []));
    expect(celdas).toEqual(expect.arrayContaining(["Código", "Diseños", 6]));
  });

  it("deja las fuentes en uno interno y se puede volver a leer para cambiarlo", async () => {
    const { turno, archivo, bytes } = await generar({ ...cotizacion, para: "interno" });
    expect(XLSX.read(bytes!, { type: "array" }).SheetNames).toContain("Fuentes");
    const leido = await turno.leerDocumentoGenerado.execute!({ archivo: archivo! }, contexto);
    expect(leido).toMatchObject({ libro: { titulo: cotizacion.titulo } });
    expect(await turno.editarDocumento.execute!({ archivo: archivo!, titulo: "Otro" }, contexto)).toMatchObject({ error: expect.stringContaining("generarExcel") });
  });

  it("no entrega un libro mal armado y dice qué corregir", async () => {
    const con = (cambio: Partial<LibroGuardado["hojas"][number]>) => generar({ ...cotizacion, hojas: [{ ...cotizacion.hojas[0], ...cambio }] });
    expect((await con({ filas: [["Portátil", "1"]] })).salida.error).toContain("2 celdas y hay 4 columnas");
    expect((await con({ instrucciones: ["Pregúntele a Hugo."] })).salida.error).toContain("alguien de afuera");
    expect((await con({ filas: [["Districom", "885", "2450000", ""], ["Promedio", "885", "2480000", ""]] })).salida.error).toContain("una columna por proveedor");
    const sedes = await con({
      columnas: [{ titulo: "Sede", tipo: "texto" }, { titulo: "Código DANE", tipo: "texto" }],
      filas: [["La Unión", "166001"], ["El Roble", "166001"]],
    });
    expect(sedes.salida.error).toContain("dos sedes distintas");
    expect(guardado.size).toBe(0);
  });
});
