import { expect, it, vi } from "vitest";
import { proyectoCosteable, CATALOGOS_INSUMOS } from "@test/fixtures/costo-insumos";
import type { ContextoFase } from "../data/obtener-contexto-fase";
import { registroEdiciones } from "../domain/edicion";
import { herramientasModelo } from "./agente-modelo";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("@/lib/storage", () => ({}));
vi.mock("@/features/mga/data/listar-catalogo-dnp", () => ({ listarCatalogoDnp: async () => [] }));
vi.mock("@/features/mga/data/obtener-productos-dnp", () => ({ obtenerProductosDnp: async () => new Map() }));
vi.mock("@/features/evaluacion-economica/data/listar-parametros-evaluacion", () => ({
  listarParametrosEvaluacion: async () => [{ codigo: "prueba", nombre: "Prueba", tasaDescuento: 0.09, rpcEstandar: null, fuente: "DNP", catalogos: CATALOGOS_INSUMOS }],
}));

const APU = "Ítem 3.2 pintura de muros por m2. Materiales 12.999,99. Mano de obra 7.000. Herramienta menor 2.000.";
const PARTES = [{ fila: 5, valor: 12_999.99 }, { fila: 4, valor: 7_000 }, { fila: 9, valor: 2_000 }];

function preparar(autor: string | null = "u1") {
  const { modelo, presupuesto } = proyectoCosteable();
  const contexto = {
    proyecto: { id: "p", estado: "en_revision", municipios: [], lineaInversion: null },
    documentos: [{ id: "d", versionId: "v", nombre: "APU.pdf" }],
    modelo: { modelo, version: 1 },
    presupuesto: { presupuesto, version: 1 },
  } as unknown as ContextoFase;
  const ediciones = registroEdiciones();
  const herramientas = herramientasModelo({ contexto, ediciones, lecturas: [{ documento: "APU.pdf", texto: APU, paginas: null }], autor });
  const llamar = (nombre: "desglosarInsumo" | "cambiarModeloMga", entrada: object) => herramientas[nombre].execute!(entrada as never, { toolCallId: "t", messages: [], context: undefined } as never);
  return { llamar, evaluacion: () => ediciones.modelo("p")?.evaluacion };
}

it("desglosa un ítem con los valores de su análisis de precios, citado", async () => {
  const { llamar, evaluacion } = preparar();
  const salida = await llamar("desglosarInsumo", { partidaId: "[pintura]", partes: PARTES, cita: { documento: "APU.pdf", fragmento: "Materiales 12.999,99. Mano de obra 7.000" } });
  expect(salida).toMatchObject({ ok: true });
  expect(evaluacion()?.desgloses?.at(-1)).toMatchObject({ partidaId: "pintura", partes: PARTES, respaldo: { tipo: "con_fuente" } });
  expect(evaluacion()?.clasificaciones?.some((c) => c.clave === "partida:pintura")).toBe(false);
});

it("no acepta partes que no cuadran, que no están en el documento o que nadie respalda", async () => {
  const { llamar, evaluacion } = preparar();
  const cita = { documento: "APU.pdf", fragmento: "Materiales 12.999,99. Mano de obra 7.000" };
  const inventadas = [{ fila: 5, valor: 12_999.99 }, { fila: 4, valor: 6_500 }, { fila: 9, valor: 2_500 }];
  for (const [entrada, error] of [
    [{ partidaId: "pintura", partes: PARTES.slice(0, 2), cita }, /suman/],
    [{ partidaId: "pintura", partes: inventadas, cita }, /no aparece 6\.500, 2\.500/],
    [{ partidaId: "pintura", partes: PARTES }, /análisis de precios unitarios/],
    [{ partidaId: "no-existe", partes: PARTES, cita }, /No hay un ítem/],
  ] as const) {
    expect(await llamar("desglosarInsumo", entrada)).toEqual({ error: expect.stringMatching(error) });
  }
  expect(evaluacion()).toBeUndefined();
  // Lo que dice el equipo en el chat vale, si hay quien lo dijo.
  expect(await llamar("desglosarInsumo", { partidaId: "pintura", partes: PARTES, dichoPorEquipo: true })).toMatchObject({ ok: true });
  expect(await preparar(null).llamar("desglosarInsumo", { partidaId: "pintura", partes: PARTES, dichoPorEquipo: true })).toHaveProperty("error");
});

it("no pone en una actividad un ítem que no está en el presupuesto", async () => {
  const { llamar } = preparar();
  expect(await llamar("cambiarModeloMga", { operaciones: [{ op: "cambiarActividad", id: "obra-0", partidaIds: ["inventado"] }] })).toEqual({ error: expect.stringContaining("inventado") });
  expect(await llamar("cambiarModeloMga", { operaciones: [{ op: "cambiarActividad", id: "obra-0", partidaIds: ["cubierta", "pintura"] }] })).toMatchObject({ ok: true });
});
