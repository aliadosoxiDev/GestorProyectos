import * as XLSX from "xlsx";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { ejecutarPython, descargarDocumento, subirArchivo } = vi.hoisted(() => ({ ejecutarPython: vi.fn(), descargarDocumento: vi.fn(), subirArchivo: vi.fn() }));
vi.mock("@/lib/codigo/ejecutor", () => ({ ejecutarPython, LIMITE_SEGUNDOS: 60, SandboxNoDisponibleError: class extends Error {} }));
vi.mock("@/lib/storage", () => ({ descargarDocumento, subirArchivo }));
vi.mock("../data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn() }));
vi.mock("../data/tramo-de-texto", () => ({ tramoDeTexto: vi.fn() }));
vi.mock("./indexar-texto", () => ({ indexarVersion: vi.fn() }));
vi.mock("./textos-expediente", () => ({ entradasExpediente: vi.fn() }));

import { SandboxNoDisponibleError } from "@/lib/codigo/ejecutor";
import type { DocumentoConMetadatos } from "./leer-documento-expediente";
import { herramientaCodigo } from "./herramienta-codigo";

const PROYECTO = "11111111-1111-4111-8111-111111111111";
const doc = (id: string, nombre: string, tamanoBytes = 10) =>
  ({ id, nombre, versionId: `v-${id}`, storagePath: `ruta/${id}`, tamanoBytes, texto: null, referencia: null }) as unknown as DocumentoConMetadatos;

const agregarDescargas = vi.fn();
const correr = (documentos: DocumentoConMetadatos[], archivos: string[], codigo = "print(1)") => {
  const h = herramientaCodigo({ proyectoId: PROYECTO, documentos, agregarDescargas });
  const una = () => h.execute!({ proposito: "prueba", archivos, codigo }, { toolCallId: "1", messages: [] } as never);
  return { una };
};

beforeEach(() => {
  vi.resetAllMocks();
  descargarDocumento.mockResolvedValue(new Uint8Array([1]));
  subirArchivo.mockResolvedValue(undefined);
  ejecutarPython.mockResolvedValue({ estado: "ok", salida: "1\n", error: "", archivos: [], omitidos: [] });
});

describe("ejecutarCodigo", () => {
  it("copia el original una sola vez por turno", async () => {
    const { una } = correr([doc("a", "Matriz.xlsx")], ["matriz"]);
    await una();
    expect(await una()).toEqual({ documentos: [{ documento: "Matriz.xlsx", ruta: "expediente/Matriz.xlsx" }], salida: "1\n" });
    expect(descargarDocumento).toHaveBeenCalledTimes(1);
  });

  it("no ejecuta si el nombre es ambiguo o los archivos pesan demasiado", async () => {
    expect(await correr([doc("a", "Encuesta A.xlsx"), doc("b", "Encuesta B.xlsx")], ["encuesta"]).una()).toMatchObject({ candidatos: ["Encuesta A.xlsx", "Encuesta B.xlsx"] });
    expect(await correr([doc("a", "Grande.xlsx", 41 * 1024 * 1024)], ["Grande.xlsx"]).una()).toMatchObject({ error: expect.stringContaining("40 MB") });
    expect(ejecutarPython).not.toHaveBeenCalled();
  });

  it("devuelve el error del código para corregirlo", async () => {
    ejecutarPython.mockResolvedValue({ estado: "error", salida: "", error: "KeyError: 'SEDE'", archivos: [], omitidos: [] });
    const salida = await correr([doc("a", "Matriz.xlsx")], ["Matriz.xlsx"]).una();
    expect(salida).toMatchObject({ error: "El código falló.", detalle: "KeyError: 'SEDE'", rutas: ["expediente/Matriz.xlsx"] });
    // Lo que falló no cuenta como documento consultado.
    expect(salida).not.toHaveProperty("documentos");
  });

  it("al fallar dice una vez cómo se lee cada hoja, con la fila donde empieza", async () => {
    const libro = XLSX.utils.book_new();
    const hoja = XLSX.utils.sheet_add_aoa({}, [["MUNICIPIO", "DANE ", "SEDE"], ["APIA", 1, "A"]], { origin: "A2" });
    XLSX.utils.book_append_sheet(libro, hoja, "Hoja1");
    descargarDocumento.mockResolvedValue(new Uint8Array(XLSX.write(libro, { type: "array", bookType: "xlsx" })));
    ejecutarPython.mockResolvedValue({ estado: "error", salida: "", error: "KeyError: 'DANE'", archivos: [], omitidos: [] });
    const { una } = correr([doc("a", "Matriz.xlsx")], ["Matriz.xlsx"]);
    expect(await una()).toMatchObject({ hojas: [{ ruta: "expediente/Matriz.xlsx", hojas: [{ leer: 'sheet_name="Hoja1", header=1', columnas: ["MUNICIPIO", "DANE ", "SEDE"] }] }] });
    expect(await una()).not.toHaveProperty("hojas");
  });

  it("copia también el documento que el script abre y no se pidió", async () => {
    const documentos = [doc("a", "Matriz.xlsx"), doc("b", "Sedes.xlsx"), doc("c", "des.xlsx")];
    await correr(documentos, ["Matriz.xlsx"], "pd.read_excel('expediente/Sedes.xlsx')").una();
    expect(ejecutarPython.mock.calls[0][0].archivos.map((a: { nombre: string }) => a.nombre)).toEqual(["Matriz.xlsx", "Sedes.xlsx"]);
  });

  it("entrega el Excel generado como descarga", async () => {
    ejecutarPython.mockResolvedValue({ estado: "ok", salida: "listo", error: "", archivos: [{ nombre: "Cruce de Sedes.xlsx", bytes: new Uint8Array([1]) }], omitidos: [] });
    await correr([], []).una();
    expect(agregarDescargas).toHaveBeenCalledWith([{ carpeta: PROYECTO, archivo: expect.stringMatching(/^[0-9a-f-]{36}-cruce-de-sedes\.xlsx$/) }]);
  });

  it("entrega las gráficas en el formato en que salieron", async () => {
    const bytes = new Uint8Array([1]);
    ejecutarPython.mockResolvedValue({ estado: "ok", salida: "listo", error: "", archivos: [{ nombre: "Cifras.PDF", bytes }, { nombre: "Matrícula.png", bytes }], omitidos: [] });
    expect(await correr([], []).una()).toMatchObject({ descargas: ["cifras.pdf", "matricula.png"] });
    expect(subirArchivo.mock.calls.map(([, , mime]) => mime).sort()).toEqual(["application/json", "application/json", "application/pdf", "image/png"]);
    const [, fuente] = subirArchivo.mock.calls.find(([ruta]) => ruta.endsWith("-cifras.json"))!;
    expect(JSON.parse(new TextDecoder().decode(fuente))).toEqual({ codigo: "print(1)", archivosUsados: [] });
  });

  it("si no hay sandbox, manda a las otras herramientas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    ejecutarPython.mockRejectedValue(new SandboxNoDisponibleError("sin Docker"));
    expect(await correr([], []).una()).toMatchObject({ error: expect.stringContaining("calcularTablasExpediente") });
  });
});
