import * as XLSX from "xlsx";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { ejecutarPython, descargarDocumento, subirArchivo, hojasConColor } = vi.hoisted(() => ({ hojasConColor: vi.fn(), ejecutarPython: vi.fn(), descargarDocumento: vi.fn(), subirArchivo: vi.fn() }));
vi.mock("@/lib/codigo/ejecutor", () => ({ ejecutarPython, LIMITE_SEGUNDOS: 60, SandboxNoDisponibleError: class extends Error {} }));
vi.mock("@/lib/documentos/hojas-con-color", () => ({ hojasConColor }));
vi.mock("@/lib/storage", () => ({ descargarDocumento, subirArchivo }));
vi.mock("../data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn() }));
vi.mock("../data/tramo-de-texto", () => ({ tramoDeTexto: vi.fn() }));
vi.mock("./indexar-texto", () => ({ indexarVersion: vi.fn() }));
vi.mock("./textos-expediente", () => ({ entradasExpediente: vi.fn() }));

import { SandboxNoDisponibleError } from "@/lib/codigo/ejecutor";
import type { DocumentoConMetadatos } from "./leer-documento-expediente";
import { herramientaCodigo } from "./herramienta-codigo";
import { tallerDeCodigo } from "./taller-codigo";
import { cronograma, hojaDeTexto } from "../../../../test/fixtures/cronograma";

const PROYECTO = "11111111-1111-4111-8111-111111111111";
const doc = (id: string, nombre: string, tamanoBytes = 10) =>
  ({ id, nombre, versionId: `v-${id}`, storagePath: `ruta/${id}`, tamanoBytes, texto: null, referencia: null }) as unknown as DocumentoConMetadatos;

const agregarDescargas = vi.fn();
const alDevolver = vi.fn();
const correr = (documentos: DocumentoConMetadatos[], archivos: string[], codigo = "print(1)", fechas?: { actividad: string; inicio?: string; fin?: string }[]) => {
  const taller = tallerDeCodigo({ proyectoId: PROYECTO, documentos, agregarDescargas, alDevolver });
  // Aquí se prueba el control de lo que sí va con código: cambiarCronograma ya dijo que no puede.
  for (const d of documentos) taller.cronogramas.set(d.id, "con codigo");
  const h = herramientaCodigo(taller);
  const una = () => h.execute!({ proposito: "prueba", archivos, codigo, fechas }, { toolCallId: "1", messages: [] } as never);
  return { una };
};

beforeEach(() => {
  vi.resetAllMocks();
  hojasConColor.mockReturnValue([]);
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
    expect(agregarDescargas).toHaveBeenCalledWith([{ carpeta: PROYECTO, archivo: expect.stringMatching(/^[0-9a-f-]{36}-cruce-de-sedes\.xlsx$/) }], []);
  });

  describe("cuando el Excel sale de un cronograma del expediente", () => {
    const [ORIGINAL, NUEVO] = [new Uint8Array([1]), new Uint8Array([2])];
    const actividades = (fin: number, tdr = fin === 59 ? 7 : 8) => [
      { codigo: "2.3", actividad: "Ejecución de la gerencia (14 meses)", barra: [fin === 59 ? 4 : 5, fin] as [number, number] },
      { codigo: "4.2", actividad: "Selección", barra: [8, 12] as [number, number] },
      { codigo: "4.3", actividad: "Términos de referencia", barra: [fin === 59 ? 4 : 5, tdr] as [number, number] },
    ];
    const entrega = (hojas: unknown[]) => {
      ejecutarPython.mockResolvedValue({ estado: "ok", salida: "ok", error: "", archivos: [{ nombre: "Cronograma.xlsx", bytes: NUEVO }], omitidos: [] });
      hojasConColor.mockImplementation((bytes: Uint8Array) => (bytes === NUEVO ? hojas : [cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, actividades(59)), hojaDeTexto("INICIAL", ["ITEM", "ACTIVIDAD"])]));
      descargarDocumento.mockResolvedValue(ORIGINAL);
      return correr([doc("a", "Cronograma.xlsx")], ["Cronograma.xlsx"], "print(1)", [{ actividad: "2.3", inicio: "2026-12-14" }]);
    };
    const corrido = (fin: number, tdr?: number) => cronograma("CRONOGRAMA", { ano: 2026, mes: 10 }, actividades(fin, tdr));

    it("no lo entrega con la barra corta o sin una hoja, y a la tercera lo entrega con el aviso", async () => {
      const { una } = entrega([corrido(60)]);
      for (let i = 0; i < 2; i++) {
        expect(await una()).toMatchObject({ error: expect.stringContaining("no se entregó"), problemas: [expect.stringContaining("«INICIAL»"), expect.stringContaining("13 de febrero de 2028")] });
      }
      expect(agregarDescargas).not.toHaveBeenCalled();
      expect(subirArchivo).not.toHaveBeenCalled();
      expect(await una()).toMatchObject({ descargas: ["cronograma.xlsx"], porRevisar: [expect.any(String), expect.any(String)] });
      expect(agregarDescargas).toHaveBeenCalledWith([expect.anything()], [expect.stringContaining("«INICIAL»"), expect.stringContaining("13 de febrero de 2028")]);
    });

    it("deja cómo entregarlo por si el tiempo se acaba antes de corregirlo", async () => {
      const { una } = entrega([corrido(60)]);
      await una();
      expect(subirArchivo).not.toHaveBeenCalled();
      await alDevolver.mock.calls.at(-1)![0]();
      expect(agregarDescargas).toHaveBeenCalledWith([expect.anything()], [expect.stringContaining("«INICIAL»"), expect.stringContaining("13 de febrero de 2028")]);
      expect(alDevolver).toHaveBeenLastCalledWith(null);
    });

    it("lo entrega de una si cuadra, y cuenta lo que quedó más corto", async () => {
      expect(await entrega([corrido(61, 7), hojaDeTexto("INICIAL", ["ITEM", "ACTIVIDAD"])]).una()).toMatchObject({ descargas: ["cronograma.xlsx"], porRevisar: ["«4.3 Términos de referencia» pasó de 4 a 3 casillas."] });
    });

    it("lo entrega sin revisar si no se puede leer", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { una } = entrega([]);
      hojasConColor.mockImplementation(() => { throw new Error("libro dañado"); });
      expect(await una()).toMatchObject({ descargas: ["cronograma.xlsx"] });
    });
  });

  describe("un cronograma que cambiarCronograma sabe correr", () => {
    const con = (mes: number, barra: [number, number], extra: { codigo: string; actividad: string; barra: [number, number] }[] = []) => [
      cronograma("CRONOGRAMA", { ano: 2026, mes }, [{ codigo: "2.3", actividad: "Ejecución de la gerencia (14 meses)", barra }, ...extra]),
      hojaDeTexto("CONTROL", ["No."]),
    ];
    const taller = () => tallerDeCodigo({ proyectoId: PROYECTO, documentos: [doc("a", "Cronograma.xlsx")], agregarDescargas, alDevolver });
    const abrirCon = (t: ReturnType<typeof taller>, fechas?: { actividad: string; inicio: string }[]) => () => herramientaCodigo(t).execute!({ proposito: "prueba", archivos: ["Cronograma.xlsx"], codigo: "print(1)", fechas }, { toolCallId: "1", messages: [] } as never);
    const GERENCIA = [{ actividad: "2.3", inicio: "2026-12-14" }];
    const quedando = (nuevo: ReturnType<typeof con>) => {
      hojasConColor.mockImplementation((b: Uint8Array) => (b[0] === 2 ? nuevo : con(6, [4, 59])));
      ejecutarPython.mockResolvedValue({ estado: "ok", salida: "", error: "", archivos: [{ nombre: "Nuevo.xlsx", bytes: new Uint8Array([2]) }], omitidos: [] });
    };

    it("corrido con código no sale aunque cuadre, y si insiste sale con el aviso", async () => {
      quedando(con(10, [5, 61]));
      const una = abrirCon(taller(), GERENCIA);
      expect(await una()).toMatchObject({ error: expect.stringContaining("cambiarCronograma"), siguiente: expect.stringContaining("cambiarCronograma") });
      expect(agregarDescargas).not.toHaveBeenCalled();
      expect(alDevolver).toHaveBeenCalledWith(expect.any(Function));
      await una();
      expect(await una()).toMatchObject({ descargas: ["nuevo.xlsx"], porRevisar: [expect.stringContaining("se movieron con código")] });
    });

    it("sale si la herramienta ya dijo que no puede, si no movió fechas o si le agregó actividades", async () => {
      quedando(con(10, [5, 61]));
      const cedido = taller();
      cedido.cronogramas.set("a", "con codigo");
      expect(await abrirCon(cedido, GERENCIA)()).toHaveProperty("descargas");
      quedando(con(6, [4, 59]));
      expect(await abrirCon(taller())()).toHaveProperty("descargas");
      quedando(con(10, [5, 61], [{ codigo: "2.4", actividad: "Liquidación", barra: [61, 64] }]));
      expect(await abrirCon(taller(), GERENCIA)()).toHaveProperty("descargas");
    });

    it("si ya lo leyó completo no lo vuelve a abrir con código, salvo que insista", async () => {
      quedando(con(6, [4, 59]));
      const t = taller();
      t.cronogramas.set("a", "leido");
      const una = abrirCon(t);
      expect(await una()).toMatchObject({ error: expect.stringContaining("leerCronograma") });
      expect(ejecutarPython).not.toHaveBeenCalled();
      await una();
      expect(ejecutarPython).toHaveBeenCalledTimes(1);
    });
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
