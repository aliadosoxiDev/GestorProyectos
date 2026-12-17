import { expect, it, vi } from "vitest";
import { nombreModelo } from "@/lib/ai/models";
import { clasificarSoporte } from "./clasificar-soporte";

const { generar, guardar, leer, env } = vi.hoisted(() => ({
  generar: vi.fn(), guardar: vi.fn(), leer: vi.fn(), env: { IA_PROVEEDOR: "deepinfra" },
}));
vi.mock("@/env", () => ({ env }));
vi.mock("ai", () => ({ generateText: generar, Output: { object: vi.fn() } }));
vi.mock("@/lib/ai/models", () => ({ modeloPorId: (id: string) => id, nombreModelo: vi.fn(async () => "deepseek"), muestreoDeterminista: () => ({}) }));
vi.mock("@/features/referencia/server/referencia", () => ({ documentoDeReferencia: (hash: string) => hash === "manual" }));
vi.mock("../data/guardar-ficha-documento", () => ({ guardarFichaDocumento: guardar }));
vi.mock("../data/obtener-para-clasificar", () => ({ obtenerParaClasificar: leer }));

it("omite referencias, versiones ya clasificadas y documentos sin texto", async () => {
  for (const doc of [undefined, { texto: "  " }, { texto: "Guía", sha256: "manual" }]) {
    leer.mockResolvedValueOnce(doc);
    await clasificarSoporte("v1");
  }
  expect(generar).not.toHaveBeenCalled();
});

it("limita el texto de entrada, conserva el cierre y guarda la ficha sin repetir municipios", async () => {
  const texto = "Inicio" + "x".repeat(21_000) + "Cierre";
  leer.mockResolvedValueOnce({ texto, nombre: "Acta" });
  generar.mockResolvedValueOnce({ output: { categoria: "Otros", resumen: "Acta", municipios: ["Apía", "Apía"] } });
  await clasificarSoporte("v2");
  const { prompt } = generar.mock.calls.at(-1)![0];
  expect(prompt).toContain("Inicio");
  expect(prompt).toContain("Cierre");
  expect(prompt.length).toBeLessThan(18_100);
  expect(guardar).toHaveBeenCalledWith("v2", texto, expect.objectContaining({ muestra: true, municipios: ["Apía"], modelo: "deepseek" }));
});

it("clasifica con el modelo cargado en local y registra su identificador", async () => {
  env.IA_PROVEEDOR = "local";
  vi.mocked(nombreModelo).mockResolvedValueOnce("modelo-local");
  leer.mockResolvedValueOnce({ texto: "Texto", nombre: "Acta" });
  generar.mockResolvedValueOnce({ output: { categoria: "Otros", resumen: "Acta", municipios: [] } });
  await clasificarSoporte("local");
  expect(nombreModelo).toHaveBeenCalledWith("lector");
  expect(generar).toHaveBeenLastCalledWith(expect.objectContaining({ model: "modelo-local" }));
  expect(guardar).toHaveBeenCalledWith("local", "Texto", expect.objectContaining({ modelo: "modelo-local" }));
});

it("no usa otro proveedor al cambiar la configuración", async () => {
  env.IA_PROVEEDOR = "anthropic";
  leer.mockClear();
  await clasificarSoporte("v3");
  expect(leer).not.toHaveBeenCalled();
});
