import { beforeEach, describe, expect, it, vi } from "vitest";

const { ejecutarPython, descargarDocumento, subirArchivo, hojasConColor } = vi.hoisted(() => ({ hojasConColor: vi.fn(), ejecutarPython: vi.fn(), descargarDocumento: vi.fn(), subirArchivo: vi.fn() }));
vi.mock("@/lib/codigo/ejecutor", () => ({ ejecutarPython, LIMITE_SEGUNDOS: 60, SandboxNoDisponibleError: class extends Error {} }));
vi.mock("@/lib/documentos/hojas-con-color", () => ({ hojasConColor }));
vi.mock("@/lib/storage", () => ({ descargarDocumento, subirArchivo }));
vi.mock("../data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn() }));
vi.mock("../data/tramo-de-texto", () => ({ tramoDeTexto: vi.fn() }));
vi.mock("./indexar-texto", () => ({ indexarVersion: vi.fn() }));
vi.mock("./textos-expediente", () => ({ entradasExpediente: vi.fn() }));

import type { DocumentoConMetadatos } from "./leer-documento-expediente";
import { herramientaCodigo } from "./herramienta-codigo";
import { herramientasCronograma } from "./herramienta-cronograma";
import { tallerDeCodigo } from "./taller-codigo";
import { cronograma, hojaDeTexto } from "../../../../test/fixtures/cronograma";

const doc = (nombre: string) => ({ id: nombre, nombre, versionId: "v", storagePath: `ruta/${nombre}`, tamanoBytes: 10, texto: null, referencia: null }) as unknown as DocumentoConMetadatos;
const GERENCIA = "Ejecución de la gerencia (plazo: 14 meses)";
const libro = (mes: { ano: number; mes: number }, barra: [number, number]) => [cronograma("CRONOGRAMA", mes, [{ codigo: "2.3", actividad: GERENCIA, barra }]), hojaDeTexto("CONTROL", ["No."])];
const ORIGINAL = libro({ ano: 2026, mes: 6 }, [4, 59]);
const PEDIDO = { proposito: "correr la gerencia", documento: "Cronograma.xlsx", actividades: [{ actividad: "2.3", inicio: "2026-12-14" }], correrDemasCon: { actividad: "2.3", cuales: "todas" as const }, nombreArchivo: "Cronograma ajustado" };

const agregarDescargas = vi.fn();
const alDevolver = vi.fn();
const herramientas = (dicho = "La gerencia arranca el 14 de diciembre de 2026") => herramientasCronograma(tallerDeCodigo({ proyectoId: "11111111-1111-4111-8111-111111111111", documentos: [doc("Cronograma.xlsx"), doc("Acta.pdf")], agregarDescargas, alDevolver }), dicho);
const opciones = { toolCallId: "1", messages: [] } as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  hojasConColor.mockReturnValue(ORIGINAL);
  descargarDocumento.mockResolvedValue(new Uint8Array([1]));
  subirArchivo.mockResolvedValue(undefined);
  ejecutarPython.mockResolvedValue({ estado: "ok", salida: "", error: "", archivos: [{ nombre: "Cronograma ajustado.xlsx", bytes: new Uint8Array([2]) }], omitidos: [], revision: [] });
});

/** Lo que el corredor le encontró a las fórmulas del archivo que salió. */
const conFormulas = (r: { graves?: string[]; problemas?: string[] }) =>
  ejecutarPython.mockResolvedValue({
    estado: "ok", salida: "", error: "", archivos: [{ nombre: "Cronograma ajustado.xlsx", bytes: new Uint8Array([2]) }], omitidos: [],
    revision: [{ archivo: "Cronograma ajustado.xlsx", original: "Cronograma.xlsx", graves: [], problemas: [], avisos: [], ...r }],
  });

/** Lo primero que se lee es el original y, al revisar, el archivo nuevo. */
const quedando = (nuevo: typeof ORIGINAL) => hojasConColor.mockImplementation((bytes: Uint8Array) => (bytes[0] === 2 ? nuevo : ORIGINAL));

describe("cambiarCronograma", () => {
  it("entrega el archivo revisado, con sus fechas y la llamada guardada para corregirlo", async () => {
    quedando(libro({ ano: 2026, mes: 10 }, [5, 61]));
    const r = await herramientas().cambiarCronograma.execute!(PEDIDO, opciones);
    expect(r).toMatchObject({ documentos: [{ documento: "Cronograma.xlsx" }], descargas: ["cronograma-ajustado.xlsx"], fechas: [expect.stringContaining("2026-12-14 a 2028-02-13")] });
    expect(r).not.toHaveProperty("porRevisar");
    const { codigo, archivos } = ejecutarPython.mock.calls[0][0];
    expect(archivos).toEqual([{ nombre: "Cronograma.xlsx", bytes: new Uint8Array([1]) }]);
    expect(codigo).toContain(JSON.stringify(PEDIDO));
  });

  it("no deja pasar por fecha del equipo una que nadie escribió", async () => {
    quedando(libro({ ano: 2026, mes: 10 }, [5, 61]));
    const r = await herramientas("Corre la gerencia a mitad de mes").cambiarCronograma.execute!({ ...PEDIDO, correrDemasCon: undefined }, opciones);
    expect(r).toMatchObject({ ajustadas: [expect.stringContaining("no está en lo que escribió el equipo")], avisoAjustadas: expect.any(String) });
    expect(await herramientas().cambiarCronograma.execute!(PEDIDO, opciones)).not.toHaveProperty("ajustadas");
  });

  it("devuelve una vez las fechas sin respaldo de los textos y los plazos, y si insiste avisa al equipo", async () => {
    quedando(libro({ ano: 2026, mes: 10 }, [5, 61]));
    const { cambiarCronograma } = herramientas();
    const conDudas = { ...PEDIDO, textos: [{ celda: "A9", texto: "Del {inicio 2.3} al 13 de enero de 2028" }], plazos: [{ actividad: "2.3", diasHabiles: 15, desde: "2026-06-01" }] };
    expect(await cambiarCronograma.execute!(conDudas, opciones)).toMatchObject({ dudas: [expect.stringContaining("13 de ene de 2028"), expect.stringContaining("1 de junio de 2026")] });
    expect(ejecutarPython).not.toHaveBeenCalled();
    expect(await cambiarCronograma.execute!(conDudas, opciones)).toMatchObject({ descargas: expect.any(Array), porRevisar: [expect.stringContaining("13 de ene"), expect.stringContaining("se contó desde")] });
    expect(ejecutarPython.mock.calls[0][0].codigo).toContain("Del 14 de diciembre de 2026 al 13 de enero de 2028");
  });

  it("no duda del vencimiento que contó el código", async () => {
    quedando(libro({ ano: 2026, mes: 10 }, [5, 61]));
    const plazos = [{ actividad: "2.3", diasHabiles: 15, desde: "2026-05-31" }];
    const r = await herramientas("La fiducia fue el 31 de mayo de 2026 y la gerencia arranca el 14 de diciembre").cambiarCronograma.execute!({ ...PEDIDO, plazos, textos: [{ celda: "A9", texto: "Venció el 23 de junio de 2026" }] }, opciones);
    expect(r).not.toHaveProperty("dudas");
    expect(r).toHaveProperty("descargas");
  });

  it("pasa por el mismo control: si las barras no cuadran no entrega, y deja cómo rescatarlo", async () => {
    quedando(libro({ ano: 2026, mes: 10 }, [5, 59]));
    expect(await herramientas().cambiarCronograma.execute!(PEDIDO, opciones)).toMatchObject({ error: expect.stringContaining("no se entregó"), problemas: expect.any(Array) });
    expect(agregarDescargas).not.toHaveBeenCalled();
    expect(alDevolver).toHaveBeenCalledWith(expect.any(Function));
  });

  it("manda a ejecutarCodigo si el libro no se deja, sin correr nada", async () => {
    hojasConColor.mockReturnValue([hojaDeTexto("Hoja", ["A"])]);
    expect(await herramientas().cambiarCronograma.execute!(PEDIDO, opciones)).toMatchObject({ error: expect.stringContaining("ejecutarCodigo") });
    expect(await herramientas().cambiarCronograma.execute!({ ...PEDIDO, documento: "Acta.pdf" }, opciones)).toMatchObject({ error: expect.stringContaining("no es un libro") });
    expect(ejecutarPython).not.toHaveBeenCalled();
  });

  it("un problema de fórmulas se avisa y no se devuelve: el script es de la aplicación", async () => {
    quedando(libro({ ano: 2026, mes: 10 }, [5, 61]));
    conFormulas({ problemas: ["H2 deja por fuera la fila 9."] });
    expect(await herramientas().cambiarCronograma.execute!(PEDIDO, opciones)).toMatchObject({ descargas: ["cronograma-ajustado.xlsx"], porRevisar: ["H2 deja por fuera la fila 9."] });
  });

  it("si al mover queda una fórmula que da error no lo entrega y pasa a ejecutarCodigo", async () => {
    quedando(libro({ ano: 2026, mes: 10 }, [5, 61]));
    conFormulas({ graves: ["H2 es =BL4 y da #REF!."] });
    expect(await herramientas().cambiarCronograma.execute!(PEDIDO, opciones)).toMatchObject({ error: expect.stringContaining("ejecutarCodigo"), problemas: ["H2 es =BL4 y da #REF!."] });
    expect(agregarDescargas).not.toHaveBeenCalled();
  });

  it("si el script falla lo dice y no entrega", async () => {
    ejecutarPython.mockResolvedValue({ estado: "error", salida: "", error: "KeyError", archivos: [], omitidos: [] });
    expect(await herramientas().cambiarCronograma.execute!(PEDIDO, opciones)).toMatchObject({ error: expect.stringContaining("ejecutarCodigo"), detalle: "KeyError" });
    expect(agregarDescargas).not.toHaveBeenCalled();
  });
});

it("leerCronograma da las actividades con sus fechas y nombra las demás hojas", async () => {
  expect(await herramientas().leerCronograma.execute!({ documento: "Cronograma.xlsx" }, opciones)).toMatchObject({
    documentos: [{ documento: "Cronograma.xlsx" }],
    hoja: "CRONOGRAMA",
    actividades: [expect.stringContaining("barra: 2026-08-01 a 2027-09-30")],
    hojasDelLibro: ["CRONOGRAMA", "CONTROL"],
  });
});

it("al leer uno que se puede correr dice cómo se corre, y desde ahí ya no va con código", async () => {
  const taller = tallerDeCodigo({ proyectoId: "11111111-1111-4111-8111-111111111111", documentos: [doc("Cronograma.xlsx")], agregarDescargas, alDevolver });
  const { leerCronograma, cambiarCronograma } = herramientasCronograma(taller, "La gerencia arranca el 14 de diciembre de 2026");
  expect(await leerCronograma.execute!({ documento: "Cronograma.xlsx" }, opciones)).toMatchObject({ siguiente: expect.stringContaining("cambiarCronograma") });
  expect(taller.cronogramas.get("Cronograma.xlsx")).toBe("leido");
  // Si la herramienta no puede, queda libre para hacerlo con código.
  ejecutarPython.mockResolvedValue({ estado: "error", salida: "", error: "KeyError", archivos: [], omitidos: [] });
  await cambiarCronograma.execute!(PEDIDO, opciones);
  expect(taller.cronogramas.get("Cronograma.xlsx")).toBe("con codigo");
});

it("con el archivo entregado no deja que lo busque ni que vuelva a abrir el original, salvo que insista", async () => {
  quedando(libro({ ano: 2026, mes: 10 }, [5, 61]));
  const taller = tallerDeCodigo({ proyectoId: "11111111-1111-4111-8111-111111111111", documentos: [doc("Cronograma.xlsx")], agregarDescargas, alDevolver });
  const { cambiarCronograma, leerCronograma } = herramientasCronograma(taller, "La gerencia arranca el 14 de diciembre de 2026");
  expect(await cambiarCronograma.execute!({ ...PEDIDO, acomodarTextos: true }, opciones)).toMatchObject({ alturas: expect.stringContaining("se lean completos") });
  expect(await leerCronograma.execute!({ documento: "cronograma-ajustado.xlsx" }, opciones)).toMatchObject({ error: expect.stringContaining("ya se le entregó") });
  const abrir = () => herramientaCodigo(taller).execute!({ proposito: "verificar", archivos: ["Cronograma.xlsx"], codigo: "print(1)" }, opciones);
  ejecutarPython.mockClear();
  expect(await abrir()).toMatchObject({ error: expect.stringContaining("ya salió") });
  expect(ejecutarPython).not.toHaveBeenCalled();
  await abrir();
  expect(ejecutarPython).toHaveBeenCalledTimes(1);
});

it("devuelve una vez el mes que corta una barra, y si insiste avisa al equipo", async () => {
  const { cambiarCronograma } = herramientas("La gerencia arranca el 14 de diciembre de 2026");
  const tarde = { ...PEDIDO, primerMes: "2027-01" };
  expect(await cambiarCronograma.execute!(tarde, opciones)).toMatchObject({ error: expect.stringContaining("cortaría la barra"), cortadas: expect.arrayContaining([expect.stringContaining("«2.3")]) });
  expect(await cambiarCronograma.execute!(tarde, opciones)).not.toHaveProperty("cortadas");
});
