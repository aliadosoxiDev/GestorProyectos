import { beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ versiones: vi.fn(), textos: vi.fn() }));
vi.mock("../data/listar-versiones-texto", () => ({ listarVersionesTexto: m.versiones }));
vi.mock("@/features/referencia/data/obtener-textos-biblioteca", () => ({ obtenerTextosBiblioteca: m.textos }));

const { buscarEnTextosBiblioteca } = await import("./buscar-en-textos");

let base: Record<string, { version: string; texto: string }>;
beforeEach(() => {
  vi.clearAllMocks();
  m.versiones.mockImplementation(async () => Object.entries(base).map(([id, { version }]) => ({ id, slug: id, version })));
  m.textos.mockImplementation(async (ids: string[]) => new Map(ids.map((id) => [id, base[id].texto])));
});

it("ordena la frase, luego las palabras sueltas y al final los relacionados, con página y extracto", async () => {
  base = {
    relacionado: { version: "a", texto: "Mejoramiento del sistema de agua veredal" },
    sueltas: { version: "a", texto: "La red veredal depende de los acueductos" },
    frase: { version: "a", texto: "[Página 1]\nPortada\n[Página 2]\nEstudio del Acueducto Veredal de Apía" },
    otro: { version: "a", texto: "Acueducto urbano" },
  };
  const r = await buscarEnTextosBiblioteca("acueducto veredal");
  expect(r.map((c) => [c.id, c.pagina, c.relacionado])).toEqual([["frase", 2, false], ["sueltas", null, false], ["relacionado", null, true]]);
  expect(r[0].extracto).toContainEqual({ texto: "Acueducto Veredal", coincide: true });
});

it("solo relee los textos que cambiaron y olvida los retirados", async () => {
  base = { uno: { version: "a", texto: "Póliza de cumplimiento" }, dos: { version: "a", texto: "Acta de inicio" } };
  // Dos a la vez: la segunda espera a la primera y no repite la lectura.
  await Promise.all([buscarEnTextosBiblioteca("poliza"), buscarEnTextosBiblioteca("poliza")]);
  expect(m.textos.mock.calls.map(([ids]) => ids)).toEqual([["uno", "dos"], []]);

  base = { dos: { version: "b", texto: "Acta con póliza" } };
  expect((await buscarEnTextosBiblioteca("poliza")).map((c) => c.id)).toEqual(["dos"]);
  expect(m.textos).toHaveBeenLastCalledWith(["dos"]);
});

it("encuentra palabras a medio escribir y no busca solo con palabras vacías", async () => {
  base = { uno: { version: "c", texto: "Acueducto de la vereda" } };
  expect(await buscarEnTextosBiblioteca("acued")).toHaveLength(1);
  expect(await buscarEnTextosBiblioteca("de la")).toEqual([]);
});

it("un fallo de lectura no bloquea la búsqueda siguiente", async () => {
  base = { uno: { version: "d", texto: "Cronograma" } };
  m.versiones.mockRejectedValueOnce(new Error("sin base"));
  await expect(buscarEnTextosBiblioteca("cronograma")).rejects.toThrow("sin base");
  expect(await buscarEnTextosBiblioteca("cronograma")).toHaveLength(1);
});
