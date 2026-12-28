import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paginasPdf } from "@/lib/documentos/texto-pdf";
import { solapesPdf } from "@/lib/documentos/solapes-pdf";
import { descargarDocumento, subirArchivo } from "@/lib/storage";
import { archivoHugo } from "../documentos";
import { documentosDelTurno } from "./generar-documento";
import { corregirBarras, editarFuenteLatex, latexGuardado, MAX_INTENTOS_LATEX, revisarTexto } from "./generar-latex";

vi.mock("@/lib/storage", () => ({ subirArchivo: vi.fn(), descargarDocumento: vi.fn(), crearUrlDeDescarga: vi.fn() }));
vi.mock("../data/listar-imagenes-expediente", () => ({ listarImagenesExpediente: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/documentos/texto-pdf", () => ({ paginasPdf: vi.fn(), contarPaginasPdf: vi.fn() }));
vi.mock("@/lib/documentos/solapes-pdf", () => ({ solapesPdf: vi.fn().mockResolvedValue([]) }));
vi.mock("@/env", () => ({ env: { LATEX_URL: "http://localhost:8891", LATEX_TOKEN: "prueba" } }));

const PROYECTO = "6f1c2a4e-8b3d-4c5e-9f7a-1b2c3d4e5f60";
const contexto = { toolCallId: "1", messages: [], context: {} };
const fuente = latexGuardado.parse({ titulo: "Cronograma de obra", cuerpo: "\\section*{Cronograma}\n\\begin{ganttchart}{1}{12}\\end{ganttchart}" });

const pdf = (avisos: string[] = []) => new Response("pdf", { headers: { "Content-Type": "application/pdf", "X-Latex-Avisos": JSON.stringify(avisos) } });
const noCompila = () => Response.json({ errores: [{ archivo: "cuerpo.tex", linea: 2, mensaje: "Undefined control sequence." }] }, { status: 422 });

type Salida = { archivos: unknown[]; error?: string; errores?: string[]; avisos?: string[]; siguiente?: string; paginas?: number };

describe("editarFuenteLatex", () => {
  it("cambia un trozo único, también con signos que un reemplazo interpretaría", () => {
    const r = editarFuenteLatex({ ...fuente, preambulo: "\\newcommand{\\x}{1}" }, [
      { buscar: "{12}", reemplazar: "{$& 24}" },
      { buscar: "{1}", reemplazar: "{2}" },
    ]);
    // {1} está en el preámbulo y en el cuerpo: no se adivina cuál.
    expect(r).toMatchObject({ error: expect.stringContaining("2 veces") });
    expect(editarFuenteLatex(fuente, [{ buscar: "{12}", reemplazar: "{$& 24}" }])).toMatchObject({ cuerpo: expect.stringContaining("{$& 24}") });
  });

  it("dice qué trozo no está", () => {
    expect(editarFuenteLatex(fuente, [{ buscar: "no existe", reemplazar: "" }])).toMatchObject({ error: expect.stringContaining("no existe") });
  });
});

describe("corregirBarras", () => {
  it("deshace las barras duplicadas y conserva los saltos de línea", () => {
    expect(corregirBarras(String.raw`\\section*{A} uno\\\\ dos \\cronograma`)).toBe(String.raw`\section*{A} uno\\ dos \cronograma`);
  });

  it("no toca un LaTeX bien escrito", () => {
    const bien = String.raw`\textbf{A}\\textit{no es comando} \\[2mm] fin`;
    expect(corregirBarras(bien)).toBe(bien);
    expect(corregirBarras(String.raw`Uno\\ dos`)).toBe(String.raw`Uno\\ dos`);
  });

  it("también en los trozos de una edición", () => {
    expect(editarFuenteLatex(fuente, [{ buscar: String.raw`\\section*{Cronograma}`, reemplazar: String.raw`\\section*{Plan}` }])).toMatchObject({
      cuerpo: expect.stringMatching(/^\\section\*\{Plan\}/),
    });
  });
});

describe("revisarTexto", () => {
  it("encuentra lo interno aunque el PDF lo parta en dos líneas, y solo en uno externo", () => {
    const paginas = ["Se propone fortalecer\nla gerencia del proyecto"];
    expect(revisarTexto(paginas, undefined).interno).toContain("gerencia");
    expect(revisarTexto(paginas, "interno").interno).toBeNull();
  });

  it("encuentra las rayas que TeX arma con guiones", () => {
    expect(revisarTexto(["Fase 1 – Diseño"], "externo").rayas).toEqual(["Fase 1 – Diseño"]);
  });
});

describe("generarLatex", () => {
  const guardado = new Map<string, Uint8Array>();
  const fetchMock = vi.fn();

  beforeEach(() => {
    guardado.clear();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.mocked(paginasPdf).mockResolvedValue(["Cronograma"]);
    vi.mocked(subirArchivo).mockImplementation(async (ruta, bytes) => void guardado.set(ruta, bytes as Uint8Array));
    vi.mocked(descargarDocumento).mockImplementation(async (ruta) => {
      const bytes = guardado.get(ruta);
      if (!bytes) throw new Error("no existe");
      return bytes;
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const enviado = (llamada: number) => JSON.parse(fetchMock.mock.calls[llamada][1].body).archivos as Record<string, string>;

  it("solo está en los hilos de un proyecto", () => {
    expect(documentosDelTurno({ proyectoId: PROYECTO }).herramientas).toHaveProperty("generarLatex");
    expect(documentosDelTurno({ usuarioId: "u" }).herramientas).not.toHaveProperty("generarLatex");
  });

  it("compila con membrete, entrega el PDF y lo deja editable otro día", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const salida = (await turno.generarLatex.execute!(fuente, contexto)) as Salida;
    expect(salida).toMatchObject({ paginas: 1 });
    expect(salida).not.toHaveProperty("avisos");
    expect(Object.keys(enviado(0)).sort()).toEqual(["aliados.png", "cuerpo.tex", "documento.tex", "preambulo.tex", "smp.png"]);
    expect(turno.conDescargas("Va.")).toContain("cronograma-de-obra.pdf");

    const { archivo } = archivoHugo.parse(salida.archivos[0]);
    const otroDia = documentosDelTurno({ proyectoId: PROYECTO });
    expect(await otroDia.editarDocumento.execute!({ archivo, titulo: "Otro" }, contexto)).toMatchObject({ error: expect.stringContaining("editarLatex") });
    expect(await otroDia.leerDocumentoGenerado.execute!({ archivo }, contexto)).toMatchObject({ latex: { cuerpo: fuente.cuerpo } });
    const editada = (await otroDia.editarLatex.execute!({ archivo, cambios: [{ buscar: "{12}", reemplazar: "{24}" }], conMembrete: false }, contexto)) as Salida;
    expect(editada.archivos).toHaveLength(1);
    expect(enviado(1)["cuerpo.tex"]).toContain("{24}");
    expect(Object.keys(enviado(1))).not.toContain("aliados.png");
  });

  it("devuelve los errores con su línea y se corrige sobre el borrador", async () => {
    fetchMock.mockImplementationOnce(async () => noCompila()).mockImplementationOnce(async () => pdf());
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const salida = (await turno.generarLatex.execute!(fuente, contexto)) as Salida;
    expect(salida).toMatchObject({ archivos: [], errores: ["cuerpo.tex, línea 2: Undefined control sequence. En: \\begin{ganttchart}{1}{12}\\end{ganttchart}"] });
    expect(await turno.leerDocumentoGenerado.execute!({ archivo: "borrador" }, contexto)).toMatchObject({ latex: { cuerpo: fuente.cuerpo } });
    expect(turno.hayDescargas()).toBe(false);
    const corregida = (await turno.editarLatex.execute!({ archivo: "borrador", cambios: [{ buscar: "{12}", reemplazar: "{6}" }] }, contexto)) as Salida;
    expect(corregida.archivos).toHaveLength(1);
  });

  it("deja de intentarlo y manda a generarDocumento", async () => {
    fetchMock.mockImplementation(async () => noCompila());
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    let salida!: Salida;
    for (let i = 0; i < MAX_INTENTOS_LATEX; i++) salida = (await turno.generarLatex.execute!(fuente, contexto)) as Salida;
    expect(salida.siguiente).toContain("generarDocumento");
    await turno.generarLatex.execute!(fuente, contexto);
    expect(fetchMock).toHaveBeenCalledTimes(MAX_INTENTOS_LATEX);
  });

  it("no entrega uno externo con algo interno, y avisa lo que se sale del margen", async () => {
    fetchMock.mockImplementation(async () => pdf(["El contenido se sale 40.0 pt del ancho cerca de la línea 3"]));
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    vi.mocked(paginasPdf).mockResolvedValueOnce(["Comentario interno: revisar"]);
    expect(await turno.generarLatex.execute!(fuente, contexto)).toMatchObject({ archivos: [], error: expect.stringContaining("comentario interno") });
    expect(turno.hayDescargas()).toBe(false);
    expect(await turno.editarLatex.execute!({ archivo: "borrador", cambios: [] }, contexto)).toMatchObject({ avisos: [expect.stringContaining("40.0 pt")] });
  });

  it("avisa textos montados y una última página casi vacía, y a la tercera deja de pedir retoques", async () => {
    fetchMock.mockImplementation(async () => pdf());
    vi.mocked(paginasPdf).mockResolvedValue(["x".repeat(900), "Una nota suelta"]);
    vi.mocked(solapesPdf).mockResolvedValueOnce([{ pagina: 1, textos: ["ALIADOS OXI", "coordina"] }]);
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const primera = (await turno.generarLatex.execute!(fuente, contexto)) as Salida;
    expect(primera.avisos).toEqual([expect.stringContaining("«ALIADOS OXI» y «coordina»"), expect.stringContaining("página 2 quedó casi vacía")]);
    await turno.generarLatex.execute!(fuente, contexto);
    const tercera = (await turno.generarLatex.execute!(fuente, contexto)) as Salida;
    expect(tercera.siguiente).toContain("No lo cambies más");
    expect(tercera.archivos).toHaveLength(1);
  });
});
