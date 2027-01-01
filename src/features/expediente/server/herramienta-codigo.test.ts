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
  const una = (otro = codigo, nombres = archivos) => h.execute!({ proposito: "prueba", archivos: nombres, codigo: otro, fechas }, { toolCallId: "1", messages: [] } as never);
  return { una, taller };
};
type Hallazgos = Partial<Record<"graves" | "problemas" | "avisos", string[]>> & { original?: string };
/** Lo que devuelve el corredor cuando el script corrió: cada Excel con lo que le encontró a sus fórmulas. */
const deja = (archivos: Record<string, Hallazgos | null>, bytes = new Uint8Array([2])) =>
  ejecutarPython.mockResolvedValue({
    estado: "ok", salida: "ok", error: "", omitidos: [],
    archivos: Object.keys(archivos).map((nombre) => ({ nombre, bytes })),
    revision: Object.entries(archivos).flatMap(([archivo, r]) => (r ? [{ archivo, original: null, graves: [], problemas: [], avisos: [], ...r }] : [])),
  });

beforeEach(() => {
  vi.resetAllMocks();
  hojasConColor.mockReturnValue([]);
  descargarDocumento.mockResolvedValue(new Uint8Array([1]));
  subirArchivo.mockResolvedValue(undefined);
  ejecutarPython.mockResolvedValue({ estado: "ok", salida: "1\n", error: "", archivos: [], omitidos: [], revision: [] });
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

  describe("lo que una ejecución del turno dejó en salida/", () => {
    const previos = () => ejecutarPython.mock.lastCall![0].previos;
    const guardado = () => JSON.parse(new TextDecoder().decode(subirArchivo.mock.lastCall![1]));
    const HACE = "pd.read_excel('expediente/Matriz.xlsx').to_excel('salida/Sedes Boyacá.xlsx')";

    it("sigue ahí en la siguiente, con el original del que salió", async () => {
      const { una } = correr([doc("a", "Matriz.xlsx")], ["Matriz.xlsx"], HACE);
      deja({ "Sedes Boyacá.xlsx": { problemas: ["No cuadra."] } });
      expect(await una()).toMatchObject({ problemas: ["No cuadra."] });
      expect(previos()).toEqual([]);
      deja({ "Sedes Boyacá.xlsx": {} });
      const arreglo = "w = openpyxl.load_workbook('salida/Sedes Boyacá.xlsx'); w.save('salida/Sedes Boyacá.xlsx')";
      expect(await una(arreglo, [])).toMatchObject({ descargas: ["sedes-boyaca.xlsx"], documentos: [{ documento: "Matriz.xlsx" }] });
      expect(previos()).toEqual([{ nombre: "Sedes Boyacá.xlsx", bytes: new Uint8Array([2]) }]);
      // Los dos scripts juntos vuelven a hacer el archivo.
      expect(guardado().codigo.startsWith(HACE) && guardado().codigo.endsWith(arreglo)).toBe(true);
      expect(guardado().archivosUsados).toEqual(["Matriz.xlsx"]);
    });

    it("lo que quedó bien sale con la corrección de lo que no", async () => {
      const { una } = correr([], []);
      deja({ "Filandia.xlsx": { avisos: ["Mira esto."] }, "Circasia.xlsx": { graves: ["#DIV/0!"] } });
      expect(await una()).toMatchObject({ problemas: ["Circasia.xlsx: #DIV/0!"], sinProblema: ["Filandia.xlsx"] });
      expect(agregarDescargas).not.toHaveBeenCalled();
      deja({ "Circasia.xlsx": {} });
      expect(await una("w = openpyxl.load_workbook('salida/Circasia.xlsx'); w.save('salida/Circasia.xlsx')")).toMatchObject({ descargas: ["circasia.xlsx", "filandia.xlsx"], porRevisar: ["Filandia.xlsx: Mira esto."] });
      // Ya salió: otra ejecución no lo entrega de nuevo.
      deja({ "Otro.xlsx": {} });
      expect(await una("print(2)")).toMatchObject({ descargas: ["otro.xlsx"] });
    });

    it("lo externo sigue siendo externo aunque la corrección no lo diga", async () => {
      const { una, taller } = correr([], []);
      const destino = vi.spyOn(taller, "entregarRevisado");
      const h = herramientaCodigo(taller);
      deja({ "alcaldia.xlsx": {} });
      const pide = (codigo: string, para?: "externo") => h.execute!({ proposito: "prueba", archivos: [], codigo, para }, { toolCallId: "1", messages: [] } as never);
      await pide("xlsxwriter.Workbook('salida/alcaldia.xlsx')", "externo");
      await pide("w = openpyxl.load_workbook('salida/alcaldia.xlsx'); w.save('salida/alcaldia.xlsx')");
      expect(destino.mock.calls.map((c) => c[4]!.para)).toEqual(["externo", "externo"]);
      expect(await una("print(1)")).not.toHaveProperty("error");
    });

    it("dos archivos que se descargan con el mismo nombre salen los dos", async () => {
      deja({ "Dotación.xlsx": {}, "Dotacion.xlsx": {} });
      expect(await correr([], []).una()).toMatchObject({ descargas: ["dotacion.xlsx", "dotacion-2.xlsx"] });
      const largo = "Dotación educativa de portátiles, tabletas y pizarras para las sedes del municipio de ";
      deja({ [`${largo}Salento.xlsx`]: {}, [`${largo}Circasia.xlsx`]: {} });
      const { descargas } = (await correr([], []).una()) as unknown as { descargas: string[] };
      expect(new Set(descargas).size).toBe(2);
    });

    it("un script que usa una gráfica anterior guarda también cómo se hizo", async () => {
      const { una } = correr([doc("a", "Matriz.xlsx")], ["Matriz.xlsx"]);
      deja({ "graf.png": null });
      await una("fig.savefig('salida/graf.png')");
      deja({ "informe.xlsx": {} });
      await una("w = xlsxwriter.Workbook('salida/informe.xlsx')\nh.insert_image('B2', 'salida/graf.png')");
      expect(guardado().codigo).toContain("savefig");
    });

    it("también deja abrir lo que hizo generarExcel, por cualquiera de sus nombres", async () => {
      const { una, taller } = correr([], []);
      const largo = "6d1e8ffa-c564-4420-9b56-bfad3ccb14a6-estudio.xlsx";
      taller.recordar({ nombres: [largo, "estudio.xlsx"], bytes: new Uint8Array([7]), docs: [], codigo: "# generarExcel" });
      for (const nombre of [largo, "estudio.xlsx"]) {
        expect(await una(`pd.read_excel('salida/${nombre}')`, [nombre])).not.toHaveProperty("error");
        expect(previos()).toEqual([{ nombre, bytes: new Uint8Array([7]) }]);
      }
    });

    it("se puede pedir por su nombre, y un script completo no arrastra el anterior", async () => {
      const { una } = correr([doc("a", "Matriz.xlsx")], ["Matriz.xlsx"], HACE);
      deja({ "Sedes Boyacá.xlsx": {} });
      await una();
      expect(await una("print(pd.read_excel('salida/Sedes Boyacá.xlsx'))", ["salida/Sedes Boyacá.xlsx"])).not.toHaveProperty("error");
      await una(HACE + " ");
      expect(guardado().codigo).toBe(HACE + " ");
      // Sin abrirlo, pedirlo no sirve de nada.
      expect(await una("print(1)", ["sedes-boyaca.xlsx"])).toMatchObject({ error: expect.stringContaining("ya se le entregó") });
    });
  });

  it("entrega el Excel generado como descarga", async () => {
    deja({ "Cruce de Sedes.xlsx": {} });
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
    const entrega = (hojas: unknown[], actividad = "2.3") => {
      deja({ "Cronograma.xlsx": {} }, NUEVO);
      hojasConColor.mockImplementation((bytes: Uint8Array) => (bytes === NUEVO ? hojas : [cronograma("CRONOGRAMA", { ano: 2026, mes: 6 }, actividades(59)), hojaDeTexto("INICIAL", ["ITEM", "ACTIVIDAD"])]));
      descargarDocumento.mockResolvedValue(ORIGINAL);
      return correr([doc("a", "Cronograma.xlsx")], ["Cronograma.xlsx"], "print(1)", [{ actividad, inicio: "2026-12-14" }]);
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

    it("si la actividad declarada no está en el cronograma y Hugo no la corrige, el equipo se entera", async () => {
      const { una } = entrega([corrido(61), hojaDeTexto("INICIAL", ["ITEM", "ACTIVIDAD"])], "9.9");
      for (let i = 0; i < 2; i++) expect(await una()).toMatchObject({ problemas: [expect.stringContaining("«9.9»")] });
      expect(await una()).toMatchObject({ descargas: ["cronograma.xlsx"], porRevisar: expect.arrayContaining([expect.stringContaining("«9.9»")]) });
    });

    it("si no se puede leer lo entrega y dice que no lo comprobó", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const { una } = entrega([]);
      hojasConColor.mockImplementation(() => { throw new Error("libro dañado"); });
      expect(await una()).toMatchObject({ descargas: ["cronograma.xlsx"], porRevisar: ["No comprobé las hojas ni las barras de «Cronograma.xlsx»: no se pudo leer."] });
    });

    it("si pesa demasiado, el nuevo o el original, también lo dice", async () => {
      const GRANDE = new Uint8Array(3 * 1024 * 1024 + 1);
      const { una } = entrega([]);
      deja({ "Cronograma.xlsx": {} }, GRANDE);
      expect(await una()).toMatchObject({ porRevisar: ["No comprobé las hojas ni las barras de «Cronograma.xlsx»: pesa más de 3 MB."] });
      const otra = entrega([hojaDeTexto("Otra", ["ITEM"])]);
      descargarDocumento.mockResolvedValue(GRANDE);
      deja({ "Ajustado.xlsx": { original: "Cronograma.xlsx" } }, NUEVO);
      expect(await otra.una()).toMatchObject({ porRevisar: [expect.stringContaining("con las de «Cronograma.xlsx»: el original pesa más de 3 MB.")] });
    });
  });

  describe("lo que el corredor encuentra en las fórmulas", () => {
    const CORTO = "Resumen!B2 es =SUM(Detalle!A1:A9) y deja por fuera la fila 10.";
    const ERROR = "Hoja!C3 es =A3/B3 y da #DIV/0!.";

    it("lo devuelve dos veces sin decir que el código falló, y después lo entrega con el aviso", async () => {
      deja({ "Cuadro.xlsx": { problemas: [CORTO], avisos: ["Ya venía en el original."] } });
      const { una } = correr([], []);
      for (let i = 0; i < 2; i++) expect(await una()).toMatchObject({ error: expect.stringContaining("El código corrió bien"), problemas: [CORTO], salida: "ok" });
      expect(agregarDescargas).not.toHaveBeenCalled();
      expect(await una()).toMatchObject({ descargas: ["cuadro.xlsx"], porRevisar: [CORTO, "Ya venía en el original."] });
      expect(agregarDescargas).toHaveBeenCalledWith([expect.anything()], [CORTO, "Ya venía en el original."]);
    });

    it("lo que solo hay que saber no lo devuelve: lo entrega con el aviso", async () => {
      deja({ "Cuadro.xlsx": { avisos: ["Se perdió 1 gráfica."] } });
      expect(await correr([], []).una()).toMatchObject({ descargas: ["cuadro.xlsx"], porRevisar: ["Se perdió 1 gráfica."] });
    });

    it("con una fórmula que da error no sale nunca, ni insistiendo ni por falta de tiempo", async () => {
      deja({ "Cuadro.xlsx": { graves: [ERROR] } });
      const { una } = correr([], []);
      for (let i = 0; i < 4; i++) {
        const r = await una();
        expect(r).toMatchObject({ problemas: [ERROR], siguiente: expect.stringContaining("no se entrega") });
        expect(r).not.toHaveProperty("descargas");
      }
      expect(alDevolver).not.toHaveBeenCalled();
      expect(subirArchivo).not.toHaveBeenCalled();
    });

    it("el que da error no frena a los demás, y el equipo sabe cuál falta", async () => {
      deja({ "Bueno.xlsx": { problemas: [CORTO] }, "Malo.xlsx": { graves: [ERROR] } });
      const { una } = correr([], []);
      expect(await una()).toMatchObject({ problemas: [`Malo.xlsx: ${ERROR}`, `Bueno.xlsx: ${CORTO}`] });
      // Si el tiempo se acaba aquí, sale solo el bueno.
      await alDevolver.mock.calls.at(-1)![0]();
      const entregado = [[{ carpeta: PROYECTO, archivo: expect.stringMatching(/-bueno\.xlsx$/) }], ["No se entregó «Malo.xlsx»: tiene fórmulas que dan error.", `Bueno.xlsx: ${CORTO}`]];
      expect(agregarDescargas.mock.calls).toEqual([entregado]);
      await una();
      expect(await una()).toMatchObject({ descargas: ["bueno.xlsx"], conError: [`Malo.xlsx: ${ERROR}`] });
      expect(agregarDescargas.mock.calls).toEqual([entregado, entregado]);
    });

    it("un archivo dañado después de uno bueno no borra el rescate del bueno", async () => {
      deja({ "Cuadro.xlsx": { problemas: [CORTO] } });
      const { una } = correr([], []);
      await una();
      deja({ "Cuadro.xlsx": { graves: [ERROR] } });
      await una();
      expect(alDevolver).toHaveBeenCalledTimes(1);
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
      deja({ "Nuevo.xlsx": {} });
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
    ejecutarPython.mockResolvedValue({ estado: "ok", salida: "listo", error: "", archivos: [{ nombre: "Cifras.PDF", bytes }, { nombre: "Matrícula.png", bytes }], omitidos: [], revision: [] });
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

  it("en un Excel externo devuelve hoja Fuentes, archivos del expediente y notas internas, salvo si ya venían en el original", async () => {
    const docs = [doc("a", "Cotizacion_AgroMaq_2026.xlsx")];
    const t = tallerDeCodigo({ proyectoId: PROYECTO, documentos: docs, agregarDescargas, alDevolver });
    t.cronogramas.set("a", "con codigo");
    const h = herramientaCodigo(t);
    const externo = [
      { nombre: "Precios", filas: [[{ texto: "Estudio de mercado interno.", color: null }]] },
      { nombre: "Fuentes", filas: [[{ texto: "Cotizacion_AgroMaq_2026.xlsx", color: null }]] },
    ];
    hojasConColor.mockReturnValueOnce([]).mockReturnValueOnce(externo);
    deja({ "Estudio.xlsx": {} });
    const devuelto = await h.execute!({ proposito: "estudio para alcaldía", archivos: ["Cotizacion_AgroMaq_2026.xlsx"], codigo: "print(1)", para: "externo" }, { toolCallId: "1", messages: [] } as never);
    expect(devuelto).toMatchObject({
      error: expect.stringContaining("no se entregó"),
      problemas: expect.arrayContaining([
        expect.stringContaining('Hoja "Precios", celda A1'),
        expect.stringContaining('Hoja "Fuentes":'),
        expect.stringContaining('Hoja "Fuentes", celda A1'),
      ]),
    });

    // Si el texto ya venía en el libro original que se edita, no se devuelve.
    hojasConColor.mockReturnValueOnce(externo).mockReturnValueOnce(externo);
    const editado = await h.execute!({ proposito: "editar libro", archivos: ["Cotizacion_AgroMaq_2026.xlsx"], codigo: "print(1)", para: "externo" }, { toolCallId: "2", messages: [] } as never);
    expect(editado).toMatchObject({ descargas: ["estudio.xlsx"] });

    // En uno interno, la hoja Fuentes se entrega sin problema.
    hojasConColor.mockReturnValueOnce([]).mockReturnValueOnce(externo);
    const interno = await h.execute!({ proposito: "estudio interno", archivos: ["Cotizacion_AgroMaq_2026.xlsx"], codigo: "print(1)", para: "interno" }, { toolCallId: "3", messages: [] } as never);
    expect(interno).toMatchObject({ descargas: ["estudio.xlsx"] });
  });
});
