import "server-only";
import { expect, it, vi } from "vitest";
import { GOBERNACIONES, PAGINA_SECOP_II } from "@/lib/ai/herramientas/honorarios";
import { fuentesInversion } from "@/lib/ai/herramientas/inversion-publica";
import { consultaFuente, consultarFuente, fuentesHugo } from "./fuentes-hugo";

vi.mock("@/lib/ai/herramientas/datos-abiertos", () => ({
  consultarSocrata: async () => [{ v: "24000000", d: "6 Mes(es)", n: "profesional" }],
}));

it("publica la cobertura de las herramientas y los enlaces originales", () => {
  expect(fuentesHugo.find((f) => f.id === "honorarios")).toMatchObject({
    departamentos: Object.keys(GOBERNACIONES), enlaces: [{ url: PAGINA_SECOP_II }],
  });
  const enlaces = fuentesHugo.find((f) => f.id === "inversion")!.enlaces;
  for (const { id } of fuentesInversion) expect(enlaces.some((e) => e.url.endsWith(id))).toBe(true);
  expect(fuentesHugo.filter((f) => f.id !== "inversion" && f.id !== "reglas").map((f) => f.id).sort())
    .toEqual([...consultaFuente.shape.fuente.options].sort());
});

it.each([
  ["honorarios", "", "4.000.000"],
  ["apu", "1-01-05", "Valor unitario"],
  ["dotacion", "aula primaria", "Proveedores"],
  ["territorio", "", "Pereira"],
  ["indices", "", "ICOCIV"],
  ["unspsc", "8011", "8011"],
])("consulta %s con los datos de las herramientas", async (fuente, consulta, esperado) => {
  const entrada = consultaFuente.parse({ fuente, departamento: "Risaralda", municipio: "Pereira", consulta });
  expect((await consultarFuente(entrada)).join("\n")).toContain(esperado);
});

it("evita atribuir precios a territorios sin cobertura", async () => {
  const entrada = consultaFuente.parse({ fuente: "apu", departamento: "Tolima", consulta: "concreto" });
  expect(await consultarFuente(entrada)).toEqual(["Selecciona un departamento disponible."]);
  expect(consultaFuente.safeParse({ fuente: "otra" }).success).toBe(false);
});
