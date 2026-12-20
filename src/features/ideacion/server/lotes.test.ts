import { beforeEach, expect, it, vi } from "vitest";
import { partesDeExpediente, type DocumentoEntrada } from "@/lib/ai/partes-documento";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { sinCopias } from "../domain/lectura";
import { claveLote } from "./avances";
import { prepararEntradas, aplicarLectura, CambioExpediente, leerLoteIdea, planDeLectura } from "./lotes";

const { textos, tramos, generar } = vi.hoisted(() => ({ textos: vi.fn(), tramos: vi.fn(), generar: vi.fn() }));
vi.mock("@/features/proyectos/data/textos-de-versiones", () => ({ textosDeVersiones: textos }));
vi.mock("@/features/proyectos/data/tramos-de-lote", () => ({ tramosDeLote: tramos }));
vi.mock("@/features/proyectos/server/textos-expediente", () => ({
  conTextoGuardado: (docs: unknown) => docs,
  entradasExpediente: () => ["a", "b", "c"].map((nombre) => ({ ...entrada(nombre, "texto"), sha256: nombre === "c" ? "otra" : "igual" })),
}));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("./agente-ideador", () => ({}));
vi.mock("@/features/conversaciones/server/modelo-elegido", () => ({ modeloElegido: () => ({ modelo: {} }) }));
vi.mock("@/lib/ai/models", () => ({ muestreoDeterminista: () => ({}) }));
vi.mock("ai", () => ({ generateText: generar, Output: { object: vi.fn() } }));
beforeEach(() => {
  vi.clearAllMocks();
  tramos.mockResolvedValue([]);
});

const presupuesto = { maxTokens: 350_000, pdfComoArchivo: false, maxPaginasArchivo: 0, maxBytesArchivo: 0 };
function entrada(nombre: string, texto: string): DocumentoEntrada {
  return { nombre, mimeType: "application/octet-stream", tamanoBytes: texto.length,
    extraido: { estado: "texto", paginas: 0, texto }, descargar: vi.fn() };
}

function datos(versiones: string[]) {
  return {
    proyecto: { nombre: "Dotación de portátiles", departamento: "Risaralda", municipios: [] },
    documentos: versiones.map((versionId) => ({ versionId })), respuestas: [],
  } as unknown as Parameters<typeof leerLoteIdea>[2];
}

it("solo agrupa archivos con la misma huella conocida y conserva el nombre original", () => {
  const a = { nombre: "A", sha256: "igual" };
  const b = { nombre: "B", sha256: "igual" };
  const c = { nombre: "A", sha256: null };
  expect(sinCopias([a, b, c, c])).toEqual({ unicos: [a, c, c], copias: [{ nombre: "B", original: "A" }] });
});

it("reúne 222 soportes con siete copias, sin omitir los grandes ni guardar su texto en el plan", async () => {
  const archivos = Array.from({ length: 222 }, (_, i) => ({ nombre: `sede-${i}`, sha256: String(i % 215) }));
  const { unicos, copias } = sinCopias(archivos);
  const versiones = unicos.map((d) => d.sha256);
  const entradas = unicos.map((d) => entrada(d.nombre, "a".repeat(11000) + "Matrícula " + d.nombre));
  textos.mockImplementation((ids: string[]) => ids.map((versionId) => ({ versionId, texto: entradas[Number(versionId)].extraido.texto })));
  generar.mockImplementation(({ prompt }: { prompt: string }) => {
    const { segmentos } = JSON.parse(prompt) as { segmentos: { segmento: number }[] };
    return { finishReason: "stop", totalUsage: { inputTokens: 123 },
      output: { segmentos: segmentos.map(({ segmento }) => ({ segmento, evidencias: [{ bloque: 11, codigo: "poblacion" }] })) } };
  });
  expect(copias).toHaveLength(7);
  expect((await partesDeExpediente(entradas, presupuesto, "idea")).omitidos.length).toBeGreaterThan(0);
  const plan = planDeLectura(entradas, versiones, presupuesto);
  expect(JSON.stringify(plan)).not.toContain("Matrícula");
  const lotes = await Promise.all(plan.lotes.map((l) => leerLoteIdea(plan, l, datos(versiones))));
  expect(lotes.length).toBeGreaterThan(1);
  expect(lotes[0].usage?.entrada).toBe(123);
  const lectura = { plan, hallazgos: lotes.flatMap((l) => l.hallazgos), filas: [] };
  const finales = aplicarLectura(entradas, versiones, lectura);
  for (const d of finales) expect(d.extraido.texto).toContain("Matrícula " + d.nombre);
  const resultado = await partesDeExpediente(finales, presupuesto, "idea");
  expect(resultado.cobertura).toEqual(Array(215).fill("texto"));
  expect(resultado.omitidos).toEqual([]);
  expect(() => aplicarLectura(entradas, versiones.slice(1), lectura)).toThrow(CambioExpediente);
});

it("selecciona filas de otra hoja al final de un XLSB, sin pagar IA por el catálogo", async () => {
  const libro = "## Hoja: Catálogo\nCódigo | Producto | Precio\n" + "1 | Silla | 500\n".repeat(4000) +
    "2 | Portátiles Risaralda | 850\n## Hoja: Cotización\nÍtem | Cantidad | Valor\n3 | 700 | 1500\nTotal | 1050000";
  const entradas = [entrada("oferta.xlsb", libro), entrada("carta.txt", "Corta")];
  const plan = planDeLectura(entradas, ["a", "b"], { ...presupuesto, maxTokens: 200 });
  textos.mockResolvedValue([{ versionId: "a", texto: libro }]);
  const lote = await leerLoteIdea(plan, plan.lotes[0], datos(plan.versiones));
  expect(generar).not.toHaveBeenCalled();
  const [seleccion, carta] = aplicarLectura(entradas, plan.versiones, { plan, ...lote });
  expect(carta).toBe(entradas[1]);
  expect(seleccion.extraido.texto).toContain("## Hoja: Catálogo\nCódigo | Producto | Precio");
  expect(seleccion.extraido.texto).toContain("2 | Portátiles Risaralda | 850");
  expect(seleccion.extraido.texto).toContain("## Hoja: Cotización\nÍtem | Cantidad | Valor\n3 | 700 | 1500\nTotal | 1050000");
  expect(seleccion.extraido.texto!.length).toBeLessThanOrEqual(plan.fuentes[0].limite);
  textos.mockResolvedValue([{ versionId: "a", texto: libro + "cambio" }]);
  await expect(leerLoteIdea(plan, plan.lotes[0], datos(plan.versiones))).rejects.toThrow(CambioExpediente);
});

it("lee de Postgres solo el tramo de cada segmento y da los mismos bloques que con el texto entero", async () => {
  const largos = ["x".repeat(9000) + "Matrícula de la sede", "y".repeat(7000) + "Cotización de portátiles"];
  const entradas = largos.map((texto, i) => entrada(`soporte-${i}`, texto));
  const plan = planDeLectura(entradas, ["a", "b"], { ...presupuesto, maxTokens: 2000 });
  const porVersion: Record<string, string> = { a: largos[0], b: largos[1] };
  const prompts: string[] = [];
  generar.mockImplementation(({ prompt }: { prompt: string }) => {
    prompts.push(prompt);
    return { finishReason: "stop", totalUsage: { inputTokens: 1 }, output: { segmentos: [] } };
  });
  textos.mockImplementation((ids: string[]) => ids.map((versionId) => ({ versionId, texto: porVersion[versionId] })));
  for (const lote of plan.lotes) await leerLoteIdea(plan, lote, datos(plan.versiones));
  const conTextoEntero = [...prompts];
  prompts.length = 0;
  textos.mockClear();
  tramos.mockImplementation((_: string, lote: { versionId: string; inicio: number; fin: number }[]) => lote.map((s, indice) => ({
    indice, versionId: s.versionId, nombre: "", mimeType: "", huella: huellaTexto(porVersion[s.versionId]),
    largo: porVersion[s.versionId].length, texto: porVersion[s.versionId].slice(s.inicio, s.fin),
  })));
  for (const lote of plan.lotes) await leerLoteIdea(plan, lote, datos(plan.versiones));
  expect(prompts).toEqual(conTextoEntero);
  expect(textos).not.toHaveBeenCalledWith(expect.arrayContaining(["a"]));

  // Un tramo que no coincide con el plan (otra huella) obliga a leer el texto entero, que detecta el cambio.
  tramos.mockResolvedValue([{ indice: 0, versionId: "a", nombre: "", mimeType: "", huella: "otra", largo: largos[0].length, texto: "" }]);
  porVersion.a = largos[0] + "cambio";
  await expect(leerLoteIdea(plan, plan.lotes[0], datos(plan.versiones))).rejects.toThrow(CambioExpediente);
});

it("descarta las copias descubiertas al extraer antes de fijar versiones y posiciones", async () => {
  const documentos = datos(["a", "b", "c"]).documentos.map((d) => ({ ...d, nombre: d.versionId, sha256: null }));
  const resultado = await prepararEntradas(documentos);
  expect(resultado.versiones).toEqual(["a", "c"]);
  expect(resultado.entradas.map((e) => e.nombre)).toEqual(["a", "c"]);
  expect(resultado.copias).toEqual([{ nombre: "b", original: "a" }]);
});

it("la clave invalida solo los lotes afectados por una huella distinta y respeta la consulta y el modelo", () => {
  const insumos = datos(["a", "b"]);
  const plan = planDeLectura([entrada("a", "x".repeat(9000)), entrada("b", "y".repeat(9000))],
    ["a", "b"], { ...presupuesto, maxTokens: 2000 });
  const claves = () => plan.lotes.map((l) => claveLote(plan, l, insumos, "modelo"));
  const originales = claves();
  plan.fuentes[0].huella = "nueva";
  expect(claves()[0]).not.toBe(originales[0]);
  expect(claves().at(-1)).toBe(originales.at(-1));
  expect(claveLote(plan, plan.lotes.at(-1)!, insumos, "otro")).not.toBe(originales.at(-1));
  insumos.indicaciones = "Priorizar escuelas rurales";
  expect(claves().at(-1)).not.toBe(originales.at(-1));
});
