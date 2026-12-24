import { beforeEach, expect, it, vi } from "vitest";
import { aplicarLotes, leerLote, planearLotes, verificarPlan } from "./lotes";
import { partesDeExpediente, type DocumentoEntrada } from "@/lib/ai/partes-documento";
import { ExpedienteCambiadoError, insumosConTextos } from "./textos-evaluacion";
import { huellaTexto } from "@/lib/ai/recuperacion";

const { env, insumos, entradas, filas, tramos, generar, presupuesto } = vi.hoisted(() => ({
  env: { IA_PROVEEDOR: "deepinfra" },
  insumos: vi.fn(), entradas: vi.fn(), filas: vi.fn(), tramos: vi.fn(), generar: vi.fn(),
  presupuesto: { maxTokens: 300_000, maxPaginasArchivo: 0, maxBytesArchivo: 0, pdfComoArchivo: false },
}));
vi.mock("@/env", () => ({ env }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("@/lib/ai/models", () => ({ modelo: vi.fn(), muestreoDeterminista: () => ({}) }));
vi.mock("@/features/expediente/server/textos-expediente", () => ({ entradasExpediente: entradas }));
vi.mock("../data/obtener-insumos", () => ({ obtenerInsumos: insumos }));
vi.mock("../data/textos-lote", () => ({ textosLote: filas }));
vi.mock("@/features/expediente/data/tramos-de-lote", () => ({ tramosDeLote: tramos }));
vi.mock("./huella", () => ({ huellaEvaluacion: () => "misma" }));
vi.mock("./agente-evaluador", () => ({ contextoEvaluacion: () => ({ presupuesto }), priorizarDocumento: (d: DocumentoEntrada) => d }));
vi.mock("ai", () => ({ generateText: generar, Output: { object: vi.fn() } }));

function preparar(n: number) {
  const documentos = Array.from({ length: n }, (_, i) => ({
    versionId: String(i), nombre: "anexo.txt", texto: { version: 3, texto: "a".repeat(11000) + "Certificación de la sede " + i },
  }));
  const originales: DocumentoEntrada[] = documentos.map((d) => ({
    nombre: d.nombre, mimeType: "text/plain", tamanoBytes: 12000, descargar: vi.fn(),
    extraido: { estado: "texto", paginas: 0, texto: d.texto.texto },
  }));
  insumos.mockResolvedValue({ documentos, proyecto: {}, requisitos: [{ codigo: "R1", comprobaciones: [] }] });
  entradas.mockResolvedValue(originales);
  filas.mockImplementation((_: string, ids: string[]) => ids.map((id) => ({ versionId: id, texto: documentos[Number(id)].texto.texto })));
  return originales;
}

beforeEach(() => {
  env.IA_PROVEEDOR = "deepinfra";
  vi.clearAllMocks();
  tramos.mockResolvedValue([]);
});

it("lee 222 soportes en lotes, recupera el cierre de todos y respeta el presupuesto final", async () => {
  const originales = preparar(222);
  generar.mockImplementation(({ prompt }: { prompt: string }) => {
    const { segmentos } = JSON.parse(prompt) as { segmentos: { segmento: number }[] };
    return {
      finishReason: "stop", totalUsage: { inputTokens: 200 },
      output: { segmentos: segmentos.map(({ segmento }) => ({ segmento, evidencias: [{ bloque: 11, codigo: "R1" }] })) },
    };
  });
  const plan = (await planearLotes("p"))!;
  expect(plan.lotes).toHaveLength(14);
  expect(JSON.stringify(plan)).not.toContain("Certificación de la sede");
  const lecturas = await Promise.all(plan.lotes.map((lote) => leerLote("p", plan, lote)));
  const hallazgos = lecturas.flatMap((l) => l.hallazgos);
  expect(hallazgos).toHaveLength(222);
  const finales = aplicarLotes(originales, { plan, hallazgos });
  for (const [i, d] of finales.entries()) {
    expect(d.extraido.texto).toContain("Certificación de la sede " + i);
    expect(d.extraido.texto!.length).toBeLessThanOrEqual(plan.fuentes[i].limite);
  }
  expect((await partesDeExpediente(finales, presupuesto, "prueba")).cobertura).toEqual(Array(222).fill("texto"));
  expect(generar).toHaveBeenCalledTimes(14);
});

it("lee por lotes los libros enormes compactados, con la cotización y sin el catálogo", async () => {
  const originales = preparar(222);
  const catalogo = `## Hoja: Segmento 1\nCódigo | Producto | Precio\n${"1001 | Mesa | 350.000\n".repeat(30_000)}`;
  const cotizacion = `## Hoja: Cotizacion\nNo. | Item | Cantidad\n${"1 | Mueble aula TIM | 5\n".repeat(600)}Valor total cotización`;
  const libro = `${catalogo}\n\n${cotizacion}`;
  originales[0] = { ...originales[0], nombre: "232.amp-conectividad4g.xlsb", mimeType: "application/octet-stream", extraido: { estado: "texto", paginas: 0, texto: libro } };
  const datos = await insumos();
  datos.documentos[0].nombre = "232.amp-conectividad4g.xlsb";
  datos.documentos[0].texto.texto = libro;
  filas.mockImplementation((_: string, ids: string[]) => ids.map((id) => ({
    versionId: id, nombre: datos.documentos[Number(id)].nombre, mimeType: id === "0" ? "application/octet-stream" : "text/plain",
    texto: datos.documentos[Number(id)].texto.texto,
  })));
  generar.mockImplementation(({ prompt }: { prompt: string }) => {
    const { segmentos } = JSON.parse(prompt) as { segmentos: { segmento: number }[] };
    return { finishReason: "stop", totalUsage: {}, output: { segmentos: segmentos.map(({ segmento }) => ({ segmento, evidencias: [] })) } };
  });
  const plan = (await planearLotes("p"))!;
  const fuente = plan.fuentes.find((f) => f.versionId === "0")!;
  expect(fuente.longitud).toBeLessThan(40_000);
  const lecturas = await Promise.all(plan.lotes.map((lote) => leerLote("p", plan, lote)));
  const textos = generar.mock.calls.map(([{ prompt }]) => prompt as string).join("");
  expect(textos).toContain("Valor total cotización");
  expect(textos).not.toContain("1001 | Mesa | 350.000\\n1001");
  expect(lecturas).toHaveLength(plan.lotes.length);
});

it("detiene la lectura si cambian las versiones o el texto", async () => {
  preparar(100);
  const plan = (await planearLotes("p"))!;
  const datos = await insumos();
  datos.documentos[0].versionId = "otra";
  await expect(verificarPlan(datos, plan)).rejects.toThrow(ExpedienteCambiadoError);
  filas.mockResolvedValueOnce([{ versionId: "0", texto: "cambio" }]);
  await expect(leerLote("p", plan, plan.lotes[0])).rejects.toThrow(ExpedienteCambiadoError);
  expect(generar).not.toHaveBeenCalled();
});

it("evita llamadas extra si todo cabe o el proveedor es distinto", async () => {
  preparar(3);
  expect(await planearLotes("p")).toBeNull();
  env.IA_PROVEEDOR = "local";
  preparar(222);
  expect(await planearLotes("p")).toBeNull();
  expect(generar).not.toHaveBeenCalled();
});

it("reserva espacio incluso con mil soportes y recupera evidencia si la selección queda vacía", async () => {
  preparar(1000);
  const masivo = (await planearLotes("p"))!;
  expect(masivo.fuentes).toHaveLength(1000);
  expect(masivo.fuentes.every((f) => f.limite === 900)).toBe(true);
  const originales = preparar(222);
  const plan = (await planearLotes("p"))!;
  plan.catalogo[0].nombre = "certificación de la sede";
  const finales = aplicarLotes(originales, { plan, hallazgos: [] });
  expect(finales.some((d) => d.extraido.texto?.includes("Coincidencia para R1"))).toBe(true);
});

it("no falla el lote si el modelo cita bloques o códigos que no existen", async () => {
  preparar(100);
  generar.mockResolvedValue({
    finishReason: "stop", totalUsage: { inputTokens: 100 },
    output: { segmentos: [{ segmento: 0, evidencias: [{ bloque: 999, codigo: "R1" }, { bloque: 0, codigo: "X9" }, { bloque: 11, codigo: "R1" }] }] },
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const plan = (await planearLotes("p"))!;
  const { hallazgos } = await leerLote("p", plan, plan.lotes[0]);
  expect(hallazgos).toEqual([{ versionId: "0", desde: 11_000, codigo: "R1" }]);
  expect(warn).toHaveBeenCalledWith(expect.stringMatching(/2 evidencias descartadas/));
  warn.mockRestore();
});

it("lee solo el tramo de cada segmento con los mismos hallazgos, y el texto entero si el tramo no se verifica", async () => {
  preparar(100);
  const enteros = filas.getMockImplementation()!;
  filas.mockImplementation((p: string, ids: string[]) => enteros(p, ids).map((f: object) => ({ ...f, nombre: "anexo.txt", mimeType: "text/plain" })));
  generar.mockImplementation(({ prompt }: { prompt: string }) => {
    const { segmentos } = JSON.parse(prompt) as { segmentos: { segmento: number }[] };
    return { finishReason: "stop", totalUsage: { inputTokens: 1 },
      output: { segmentos: segmentos.map(({ segmento }) => ({ segmento, evidencias: [{ bloque: 11, codigo: "R1" }] })) } };
  });
  const plan = (await planearLotes("p"))!;
  const conTextoEntero = await leerLote("p", plan, plan.lotes[0]);
  const prompt = generar.mock.calls[0][0].prompt;
  const { documentos } = await insumos();
  const texto = (id: string) => documentos[Number(id)].texto.texto as string;
  tramos.mockImplementation((_: string, lote: { versionId: string; inicio: number; fin: number }[]) => lote.map((s, indice) => ({
    indice, versionId: s.versionId, nombre: "anexo.txt", mimeType: "text/plain",
    huella: huellaTexto(texto(s.versionId)), largo: texto(s.versionId).length, texto: texto(s.versionId).slice(s.inicio, s.fin),
  })));
  filas.mockClear();
  generar.mockClear();
  expect(await leerLote("p", plan, plan.lotes[0])).toEqual(conTextoEntero);
  expect(generar.mock.calls[0][0].prompt).toBe(prompt);
  expect(filas).not.toHaveBeenCalled();

  // Un libro se lee entero: sus posiciones son del texto compactado.
  tramos.mockImplementation((_: string, lote: { versionId: string }[]) => lote.map((s, indice) => ({
    indice, versionId: s.versionId, nombre: "oferta.xlsx", mimeType: "", huella: huellaTexto(texto(s.versionId)),
    largo: texto(s.versionId).length, texto: "",
  })));
  await leerLote("p", plan, plan.lotes[0]);
  expect(filas).toHaveBeenCalled();
});

it("planea igual con metadatos y recupera el texto íntegro en las tres corridas", async () => {
  const originales = preparar(100);
  const datos = await insumos();
  const proyectoId = "plan-sin-texto";
  const completo = (await planearLotes(proyectoId))!;
  const textos = originales.map((d) => d.extraido.texto!);
  const documentos = originales.map((d, i) => ({
    versionId: String(i), nombre: d.nombre, mimeType: d.mimeType,
    texto: { version: 3, estado: "texto", paginas: 0, longitudUtf16: textos[i].length, huella: huellaTexto(textos[i]) },
  }));
  insumos.mockResolvedValue({ ...datos, documentos });
  entradas.mockResolvedValue(originales.map((d) => ({ ...d, extraido: { ...d.extraido, texto: null } })));
  filas.mockClear();
  const plan = (await planearLotes(proyectoId))!;
  expect(plan).toEqual(completo);
  expect(filas).not.toHaveBeenCalled();

  for (let i = 0; i < 3; i++) {
    const corrida = (await insumosConTextos(proyectoId))!;
    expect(corrida.documentos.map((d) => d.texto?.texto)).toEqual(textos);
    await verificarPlan(corrida, plan);
  }
  expect(filas).toHaveBeenCalledTimes(1);
  datos.documentos[0].texto.texto = "Contenido actualizado";
  documentos[0].texto.huella = huellaTexto("Contenido actualizado");
  const cambio = (await insumosConTextos(proyectoId))!;
  expect(filas).toHaveBeenLastCalledWith(proyectoId, ["0"]);
  await expect(verificarPlan(cambio, plan)).rejects.toThrow(ExpedienteCambiadoError);
});
