import "server-only";
import { generateText } from "ai";
import { beforeEach, expect, it, vi } from "vitest";
import type { Turno } from "../entrevista";
import { archivosDeCarpeta } from "./archivos-borrador";
import { entrevistar } from "./entrevistar";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), generateText: vi.fn() }));
vi.mock("@/lib/ai/models", () => ({ modelo: vi.fn(async () => "modelo"), muestreoDeterminista: () => ({}), opcionesAnthropic: () => ({}) }));
vi.mock("./leer-expediente", () => ({ catalogosLectura: "" }));
vi.mock("./archivos-borrador", () => ({ archivosSubidos: () => [], archivosDeCarpeta: vi.fn() }));
vi.mock("./herramientas-borrador", () => ({ herramientasBorrador: () => ({}), inventarioBorrador: () => "- Seguimiento.xlsx" }));

const turno: Turno = {
  id: "7c1f6c0e-3f0b-4a52-9f4e-0d6a5a4b1c11", modo: "expediente", ficha: "{}", lectura: false,
  mensajes: [{ autor: "usuario", texto: "Está en el drive" }], carpetaDriveId: "carpeta-1234",
};
const salida = { texto: "Hay 137 sedes.", opciones: [], origen: null, formuladoPor: null, descripcion: "", cambios: [] };
const generar = vi.mocked(generateText) as unknown as ReturnType<typeof vi.fn>;
/** Lo que recibió la llamada que escribe la respuesta: siempre la última. */
const contexto = () => JSON.parse(generar.mock.lastCall![0].prompt);

beforeEach(() => {
  generar.mockReset();
  vi.mocked(archivosDeCarpeta).mockResolvedValue([{ nombre: "Seguimiento.xlsx", mimeType: "", descargar: vi.fn() }]);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

const consulta = (text: string) => ({ text, steps: [{ toolCalls: [{}], toolResults: [{ toolName: "calcularTablasExpediente", input: {}, output: { filas: 137 } }] }] });

it("pasa a la respuesta lo que encontró en los archivos", async () => {
  generar.mockResolvedValueOnce(consulta("137 sedes habitables")).mockResolvedValueOnce({ output: salida });
  expect(await entrevistar(turno)).toMatchObject({ texto: "Hay 137 sedes." });
  expect(contexto()).toMatchObject({ archivos: "- Seguimiento.xlsx", consulta: "137 sedes habitables" });
});

it("si el modelo no escribe notas, pasa los resultados en vez de decir que falló", async () => {
  generar.mockResolvedValueOnce(consulta("")).mockResolvedValueOnce({ output: salida });
  await entrevistar(turno);
  expect(contexto().consulta).toContain('{"filas":137}');
});

it("descarta lo que escriba sin haber abierto archivos", async () => {
  generar.mockResolvedValueOnce({ text: "Son 200 sedes", steps: [{ toolCalls: [], toolResults: [] }] }).mockResolvedValueOnce({ output: salida });
  await entrevistar(turno);
  expect(contexto()).not.toHaveProperty("consulta");
});

it("responde aunque la consulta o la carpeta fallen", async () => {
  generar.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce({ output: salida });
  await entrevistar(turno);
  expect(contexto().consulta).toContain("problema técnico");

  vi.mocked(archivosDeCarpeta).mockRejectedValueOnce(new Error("404"));
  generar.mockReset().mockResolvedValueOnce({ output: salida });
  await entrevistar(turno);
  expect(contexto().archivos).toContain("volver a preguntar");
});

it("no consulta al terminar la lectura ni sin archivos", async () => {
  generar.mockResolvedValue({ output: salida });
  await entrevistar({ ...turno, lectura: true });
  await entrevistar({ ...turno, carpetaDriveId: undefined });
  expect(generar).toHaveBeenCalledTimes(2);
  expect(contexto()).not.toHaveProperty("archivos");
});
