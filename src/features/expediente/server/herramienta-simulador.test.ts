import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { obtenerIndice, descargarOriginal, subirArchivo } = vi.hoisted(() => ({ obtenerIndice: vi.fn(), descargarOriginal: vi.fn(), subirArchivo: vi.fn() }));
vi.mock("@/features/referencia/server/indice", () => ({ obtenerIndice }));
vi.mock("@/features/referencia/server/descarga-original", () => ({ descargarOriginal }));
vi.mock("@/lib/storage", () => ({ subirArchivo }));

import { herramientaSimulador } from "./herramienta-simulador";

const PROYECTO = "11111111-1111-4111-8111-111111111111";
const agregarDescargas = vi.fn();
const cotejarAlcance = vi.fn();
const correr = (entrada: object) =>
  herramientaSimulador({ proyectoId: PROYECTO, agregarDescargas, cotejarAlcance }).cotizarSimulador.execute!({ correspondencia: "es_lo_que_pidieron", origenCantidades: "las_dio_el_equipo", gravamenes: [], ...entrada } as never, { toolCallId: "1", messages: [] } as never) as unknown as Promise<Record<string, unknown>>;
const entregas = [
  { municipio: "Pereira", direccion: "Sede cocina", items: [{ codigo: "466", cantidad: 10 }] },
  { municipio: "Apía", direccion: "Sede aulas", items: [{ codigo: "101", cantidad: 2 }] },
];

beforeEach(() => {
  vi.resetAllMocks();
  cotejarAlcance.mockResolvedValue({ avisos: [] });
  descargarOriginal.mockResolvedValue(new Uint8Array(readFileSync("test/fixtures/simulador-dotaciones-reducido.xlsm")));
  obtenerIndice.mockResolvedValue({ documentos: [{ titulo: "Simulador", archivo: "014. 228.dotacion_escolar3g_v15_19-11-2026.xlsm" }] });
});

it("cotiza sin tocar la biblioteca y suma los segmentos", async () => {
  const r = await correr({ entregas });
  const segmentos = r.segmentos as { cotizacion: { total: number } }[];
  expect(segmentos).toHaveLength(2);
  expect(r.total).toBeCloseTo(segmentos.reduce((t, s) => t + s.cotizacion.total, 0), 2);
  expect(obtenerIndice).not.toHaveBeenCalled();
});

it("entrega un simulador por segmento, cada entrega con su dirección, y dice qué falta", async () => {
  const r = await correr({ entregas, archivo: { entidad: "Gobernación de Risaralda" } });
  expect(agregarDescargas.mock.calls[0][0].map((a: { archivo: string }) => a.archivo.slice(37))).toEqual([
    "simulador-dotacion-escolar-segmento-4.xlsm", "simulador-dotacion-escolar-segmento-1.xlsm",
  ]);
  expect(r.faltanEnElArchivo).toContain("correo de contacto");
  expect(r.faltanEnElArchivo).not.toContain("dirección de cada entrega");
});

it("sin el simulador en la biblioteca, cotiza y pide subirlo", async () => {
  obtenerIndice.mockResolvedValue({ documentos: [] });
  expect(await correr({ entregas, archivo: {} })).toMatchObject({ total: expect.any(Number), avisoArchivo: expect.stringContaining("Biblioteca") });
  expect(subirArchivo).not.toHaveBeenCalled();
});

it("explica el error de un código que no existe", async () => {
  expect(await correr({ entregas: [{ municipio: "Apía", items: [{ codigo: "999", cantidad: 1 }] }] })).toMatchObject({ error: expect.stringContaining("999") });
});

it("avisa que las estampillas ya van en el total", async () => {
  expect(await correr({ entregas, gravamenes: [{ nombre: "Pro cultura", porcentaje: 0.02 }] })).toMatchObject({ gravamenes: expect.stringMatching(/Ya incluidos.*Pro cultura 2 %/) });
});

it("no cotiza cantidades que el equipo no dio ni confirmó", async () => {
  const r = await correr({ entregas, origenCantidades: "sin_confirmar", archivo: {} });
  expect(r).toEqual({ error: expect.stringContaining("pregúntale") });
  expect(subirArchivo).not.toHaveBeenCalled();
});

it("no cotiza un ítem parecido que el equipo no escogió", async () => {
  expect(await correr({ entregas, correspondencia: "es_un_parecido" })).toEqual({ error: expect.stringContaining("cuál usar") });
  expect(await correr({ entregas, correspondencia: "lo_eligio_el_equipo" })).toMatchObject({ total: expect.any(Number) });
});

it("compara con el alcance: un error detiene la cuenta y un aviso la acompaña", async () => {
  cotejarAlcance.mockResolvedValueOnce({ error: "No coincide" });
  expect(await correr({ entregas, origenCantidades: "alcance_vigente" })).toEqual({ error: "No coincide" });
  expect(cotejarAlcance).toHaveBeenLastCalledWith(entregas, true);
  cotejarAlcance.mockResolvedValueOnce({ avisos: ["Apía no está"] });
  expect(await correr({ entregas })).toMatchObject({ avisosAlcance: ["Apía no está"], total: expect.any(Number) });
  expect(cotejarAlcance).toHaveBeenLastCalledWith(entregas, false);
});

describe("sobre una cotización anterior", () => {
  const aulas = (primaria: number) => [
    { municipio: "Apía", departamento: "Risaralda", items: [{ codigo: "101", cantidad: primaria }] },
    { municipio: "Balboa", departamento: "Risaralda", items: [{ codigo: "102", cantidad: 15 }] },
  ];
  const items = [{ codigo: "101", cantidad: 20 }, { codigo: "102", cantidad: 15 }];
  const cotizada = async (region: string) => ({ region, total: (await correr({ entregas: aulas(20), region })).total as number, items });

  it("conserva la región, aunque no se escriba igual, y calcula la diferencia", async () => {
    const anterior = await cotizada("Región 8 Nacional");
    const r = await correr({ entregas: aulas(25), anterior });
    expect(r.comparacion).toEqual({
      totalAnterior: anterior.total, totalNuevo: r.total, diferenciaConIva: expect.closeTo((r.total as number) - anterior.total, 2),
      porcentaje: "14,1 %", region: "Región 8 - Nacional",
    });
  });

  it("si el equipo pide otra región, esa manda y avisa que no son comparables", async () => {
    const r = await correr({ entregas: aulas(25), anterior: await cotizada("Región 8 Nacional"), region: "Región 1" });
    expect(r.comparacion).toMatchObject({ region: "Región 1", aviso: expect.stringContaining("Región 8 Nacional") });
  });

  it("avisa si el pedido nuevo perdió un ítem", async () => {
    const r = await correr({ entregas: aulas(25).slice(0, 1), anterior: await cotizada("Región 8 Nacional") });
    expect(r.comparacion).toMatchObject({ itemsQueYaNoEstan: expect.stringContaining("102 (15)") });
  });
});
