import { expect, it, vi } from "vitest";
import type { Requisito } from "@/db/schema";

const agente = vi.hoisted(() => ({ evaluados: [] as string[] }));
vi.mock("./agente-evaluador", () => ({
  evaluarCompletitud: async () => ({ finishReason: "stop", cobertura: [], salida: { resultados: agente.evaluados.map((codigo) => ({ codigo })) } }),
}));
vi.mock("./lotes", () => ({ aplicarLotes: () => [] }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: async () => null }));
vi.mock("@/features/expediente/server/textos-expediente", () => ({ entradasExpediente: async () => [] }));

const { evaluarExpediente } = await import("./evaluar-expediente");

const requisitos = ["R1", "R2", "R3"].map((codigo) => ({ codigo }) as Requisito);
const evaluar = () => evaluarExpediente({ proyecto: {} as never, requisitos, documentos: [], presupuesto: null, criterios: null, alcance: null });

it("una corrida que deja sin evaluar la mayoría de los requisitos falla para que se repita", async () => {
  agente.evaluados = [];
  await expect(evaluar()).rejects.toThrow("3 de 3");
  // Un código que no está en el catálogo no cuenta como evaluado.
  agente.evaluados = ["R1", "OTRO"];
  await expect(evaluar()).rejects.toThrow("2 de 3");
});

it("con uno solo sin evaluar decide la votación de las corridas", async () => {
  agente.evaluados = ["R1", "R2"];
  await expect(evaluar()).resolves.toMatchObject({ salida: { resultados: [{ codigo: "R1" }, { codigo: "R2" }] } });
});
