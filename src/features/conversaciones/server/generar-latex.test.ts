import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { contarPaginasPdf, paginasPdf } from "@/lib/documentos/texto-pdf";
import { solapesPdf } from "@/lib/documentos/solapes-pdf";
import { descargarDocumento, subirArchivo } from "@/lib/storage";
import { archivoHugo } from "../documentos";
import { documentosDelTurno } from "./generar-documento";
import { corregirBarras, editarFuenteLatex, latexGuardado, MAX_INTENTOS_LATEX, MAX_RETOQUES, revisarTexto, sinTildesEnLatex } from "./generar-latex";
import { mirarArchivo, revisarVisualmente } from "./ver-documento";

vi.mock("@/lib/storage", () => ({ subirArchivo: vi.fn(), descargarDocumento: vi.fn(), crearUrlDeDescarga: vi.fn().mockResolvedValue("https://ejemplo.co") }));
vi.mock("../data/listar-imagenes-expediente", () => ({ listarImagenesExpediente: vi.fn().mockResolvedValue([]) }));
vi.mock("@/lib/documentos/texto-pdf", () => ({ paginasPdf: vi.fn(), contarPaginasPdf: vi.fn() }));
vi.mock("@/lib/documentos/solapes-pdf", () => ({ solapesPdf: vi.fn().mockResolvedValue([]) }));
vi.mock("./ver-documento", () => ({ MAX_PAGINAS_VISIBLES: 25, revisarVisualmente: vi.fn().mockResolvedValue(null), mirarArchivo: vi.fn().mockResolvedValue("Es verde.") }));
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

  it("separa del salto de línea un [dato] por completar, y respeta una medida", () => {
    expect(corregirBarras("[Nombre]\\\\\n[Cargo de quien firma]\\\\[2mm] fin \\textbf{x}")).toBe("[Nombre]\\\\{}\n[Cargo de quien firma]\\\\[2mm] fin \\textbf{x}");
    expect(corregirBarras("a\\\\[\\baselineskip] \\textbf{b}")).toBe("a\\\\[\\baselineskip] \\textbf{b}");
  });

  it("también en los trozos de una edición", () => {
    expect(editarFuenteLatex(fuente, [{ buscar: String.raw`\\section*{Cronograma}`, reemplazar: String.raw`\\section*{Plan}` }])).toMatchObject({
      cuerpo: expect.stringMatching(/^\\section\*\{Plan\}/),
    });
  });
});

describe("sinTildesEnLatex", () => {
  it("encuentra el texto sin tildes y no confunde las órdenes ni los archivos", () => {
    const con = (cuerpo: string) => sinTildesEnLatex({ ...fuente, cuerpo });
    expect(con(String.raw`\section*{Areas} Los \textbf{disenios} y su comparacion`)).toEqual(["Areas", "disenios", "comparacion"]);
    expect(con(String.raw`\includegraphics{cotizacion} \color{seccion} \seccion Diseños del área % comparacion`)).toEqual([]);
  });

  it("no entrega el PDF y pide escribirlo bien", async () => {
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const salida = (await turno.herramientas.generarLatex!.execute!({ ...fuente, cuerpo: "Areas, disenios y comparacion" } as never, contexto as never)) as Salida;
    expect(salida).toMatchObject({ archivos: [], error: expect.stringContaining("sin tildes") });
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

  it("está en los chats de un proyecto y en el personal, que no puede volver a entregar un archivo", () => {
    expect(documentosDelTurno({ proyectoId: PROYECTO }).herramientas).toHaveProperty("generarLatex");
    const personal = documentosDelTurno({ usuarioId: "u" }).herramientas;
    expect(personal).toHaveProperty("generarLatex");
    expect(personal).not.toHaveProperty("entregarArchivo");
  });

  it("en el chat personal guarda el PDF de cada persona y lo deja editable otro día", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const salida = (await documentosDelTurno({ usuarioId: "ana" }).generarLatex.execute!(fuente, contexto)) as { archivos: { carpeta: string; archivo: string }[] };
    const [{ carpeta, archivo }] = salida.archivos;
    expect(carpeta).toBe("personal");
    expect([...guardado.keys()]).toContain(`generados/ana/${archivo}`);
    const leer = (usuarioId: string) => documentosDelTurno({ usuarioId }).leerDocumentoGenerado.execute!({ archivo }, contexto);
    expect(await leer("ana")).toHaveProperty("latex");
    expect(await leer("beto")).toHaveProperty("error");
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
    expect(enviado(1)["documento.tex"]).not.toContain("aliados.png");
    expect(Object.keys(enviado(1))).toContain("aliados.png");
  });

  it("cambia solo el color del cronograma y no entrega una edición sin efecto", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const cronograma = { meses: 12, actividades: [{ nombre: "Compra", desde: 1, hasta: 2 }] };
    const conFigura = { ...fuente, cuerpo: "\\section*{Cronograma de actividades de la obra}\n\\cronograma", cronograma };
    const { archivos } = (await turno.generarLatex.execute!(conFigura, contexto)) as Salida;
    const { archivo } = archivoHugo.parse(archivos[0]);

    for (const cual of [archivo, "borrador"]) {
      expect(await turno.editarLatex.execute!({ archivo: cual, cambios: [], cronograma }, contexto)).toMatchObject({ archivos: [], error: expect.stringContaining("No cambió nada") });
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const verde = (await turno.editarLatex.execute!({ archivo, cambios: [], cronograma: { color: "2E7D32" } }, contexto)) as Salida;
    expect(verde.archivos).toHaveLength(1);
    expect(enviado(1)["documento.tex"]).toContain("{HTML}{2E7D32}");
    expect(enviado(1)["documento.tex"]).toContain("\\ganttbar{Compra}{1}{2}");

    const estilo = [{ buscar: "\\cronograma", reemplazar: "\\tikzset{gantt bar/.append style={fill=green}}\\cronograma" }];
    expect(await turno.editarLatex.execute!({ archivo, cambios: estilo }, contexto)).toMatchObject({ archivos: [], error: expect.stringContaining("color") });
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

  it("cambia la página sin volver a cargar geometry y explica un archivo que no está", async () => {
    fetchMock.mockImplementation(async () => Response.json({ errores: [{ archivo: "cuerpo.tex", linea: 1, mensaje: "Unable to load picture or PDF file 'logo.png'." }] }, { status: 422 }));
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const salida = (await turno.generarLatex.execute!({ ...fuente, preambulo: "\\usepackage[paperwidth=11in,margin=1cm]{geometry}" }, contexto)) as Salida;
    expect(enviado(0)["preambulo.tex"]).toBe("\\geometry{paperwidth=11in,margin=1cm}\n");
    expect(salida.errores![0]).toContain("Archivos disponibles: aliados.png, smp.png");
  });

  it("encuentra un trozo escrito antes de separar el salto de línea", () => {
    const cuerpo = corregirBarras("\\textbf{Señora}\\\\\n[Nombre completo]");
    expect(editarFuenteLatex({ ...fuente, cuerpo }, [{ buscar: "Señora}\\\\\n[Nombre completo]", reemplazar: "Doctora}" }])).toMatchObject({ cuerpo: "\\textbf{Doctora}" });
  });

  it("la versión corregida reemplaza a la del mismo turno aunque cambie el título", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    await turno.generarLatex.execute!(fuente, contexto);
    await turno.editarLatex.execute!({ archivo: "borrador", cambios: [], titulo: "Otro nombre" }, contexto);
    expect(turno.conDescargas("Va.")).toContain("otro-nombre.pdf");
    expect(turno.conDescargas("Va.")).not.toContain("cronograma-de-obra.pdf");
    expect(await turno.leerDocumentoGenerado.execute!({ archivo: "otro-nombre.pdf" }, contexto)).toMatchObject({ aviso: expect.stringContaining("no cómo se ve") });
  });

  it("no vuelve a entregar un PDF que no cumple lo pedido, salvo que insista", async () => {
    vi.mocked(contarPaginasPdf).mockResolvedValue(1);
    const archivo = "93d42516-c210-4f12-a2c4-15086361ba5a-cronograma.pdf";
    guardado.set(`${PROYECTO}/generados/${archivo}`, new Uint8Array([1]));
    vi.mocked(revisarVisualmente).mockResolvedValueOnce({ descripcion: "", pedidos: [{ pedido: "barras verdes", seVe: "grises", cumple: false }], defectos: [] });
    const turno = documentosDelTurno({ proyectoId: PROYECTO }, { pedido: "que sean verdes las barras" });
    expect(await turno.entregarArchivo.execute!({ archivo }, contexto)).toMatchObject({ error: expect.stringContaining("se ve: grises") });
    expect(turno.hayDescargas()).toBe(false);
    expect(await turno.entregarArchivo.execute!({ archivo }, contexto)).toMatchObject({ ok: true });
    expect(turno.hayDescargas()).toBe(true);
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

  it("avisa textos montados y una última página casi vacía, y al agotar los retoques deja de pedirlos", async () => {
    fetchMock.mockImplementation(async () => pdf());
    vi.mocked(paginasPdf).mockResolvedValue(["x".repeat(900), "Una nota suelta"]);
    vi.mocked(solapesPdf).mockResolvedValueOnce([{ pagina: 1, textos: ["ALIADOS OXI", "coordina"] }]);
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const primera = (await turno.generarLatex.execute!(fuente, contexto)) as Salida;
    expect(primera.avisos).toEqual([expect.stringContaining("«ALIADOS OXI» y «coordina»"), expect.stringContaining("página 2 quedó casi vacía")]);
    for (let i = 1; i < MAX_RETOQUES; i++) await turno.generarLatex.execute!(fuente, contexto);
    const tercera = (await turno.generarLatex.execute!(fuente, contexto)) as Salida;
    expect(tercera.siguiente).toContain("No lo cambies más");
    expect(tercera.archivos).toHaveLength(1);
  });

  it("compila tal cual un documento completo, con las figuras y los logos a la mano", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const cuerpo = "\\documentclass{article}\n\\input{figuras}\n\\begin{document}\nAfiche a mi gusto\n\\end{document}";
    const salida = await turno.generarLatex.execute!({ titulo: "Afiche", preambulo: "", cuerpo }, contexto);
    expect(salida).toMatchObject({ archivos: [expect.anything()], logos: ["aliados.png", "smp.png"] });
    expect(enviado(0)["documento.tex"]).toBe(`${cuerpo}\n`);
    expect(enviado(0)["figuras.tex"]).toContain("\\definecolor{hugonoche}");
    expect(Object.keys(enviado(0))).not.toContain("cuerpo.tex");

    const sinFin = await turno.generarLatex.execute!({ titulo: "Afiche", preambulo: "", cuerpo: cuerpo.replace("\\end{document}", "") }, contexto);
    expect(sinFin).toMatchObject({ archivos: [], error: expect.stringContaining("\\end{document}") });
  });

  it("revisa la página contra lo que escribió el equipo y devuelve lo que no se cumplió", async () => {
    fetchMock.mockImplementation(async () => pdf());
    const revision = { descripcion: "Un cronograma gris.", pedidos: [{ pedido: "barras verdes", seVe: "barras grises", cumple: false }, { pedido: "12 meses", seVe: "12 meses", cumple: true }], defectos: [{ pagina: 1, problema: "El título está cortado" }] };
    vi.mocked(revisarVisualmente).mockResolvedValueOnce(revision);
    const turno = documentosDelTurno({ proyectoId: PROYECTO }, { pedido: "que sean verdes las barras" });
    const salida = (await turno.generarLatex.execute!({ ...fuente, comprobar: ["barras verdes"] }, contexto)) as Salida;
    expect(vi.mocked(revisarVisualmente).mock.lastCall![0]).toMatchObject({ pedido: "que sean verdes las barras", comprobar: ["barras verdes"] });
    expect(salida).toMatchObject({ revision, avisos: ["No cumple lo pedido, «barras verdes». Se ve: barras grises", "Página 1: El título está cortado"] });
    await turno.generarLatex.execute!({ ...fuente, comprobar: "barras verdes\n12 meses" }, contexto);
    expect(vi.mocked(revisarVisualmente).mock.lastCall![0]).toMatchObject({ comprobar: ["barras verdes", "12 meses"] });
    // Lo que se comprueba es del turno: no queda en la fuente guardada.
    expect([...guardado].filter(([ruta]) => ruta.endsWith(".json")).map(([, b]) => new TextDecoder().decode(b)).join()).not.toContain("comprobar");
  });

  it("dice que nadie miró la página si no hay con qué", async () => {
    fetchMock.mockImplementation(async () => pdf());
    expect(await documentosDelTurno({ proyectoId: PROYECTO }).generarLatex.execute!(fuente, contexto)).toMatchObject({ revision: expect.stringContaining("No digas cómo quedó") });
  });

  it("mira un archivo del expediente por su nombre, y no un Word", async () => {
    guardado.set("ruta/formato.png", new Uint8Array([1]));
    const original = (nombre: string, mimeType: string) => ({ nombre, mimeType, storagePath: "ruta/formato.png", tamanoBytes: 1 });
    const { verDocumento } = documentosDelTurno({ proyectoId: PROYECTO }, { originales: [original("Formato Alcaldía.png", "image/png"), original("Carta.docx", "application/msword")] });
    const ver = (archivo: string) => verDocumento.execute!({ archivo, pregunta: "¿De qué color es?" }, contexto);
    expect(await ver("formato alcaldia.png")).toMatchObject({ seVe: "Es verde." });
    expect(vi.mocked(mirarArchivo).mock.lastCall![0]).toMatchObject({ mediaType: "image/png" });
    expect(await ver("Carta.docx")).toMatchObject({ error: expect.stringContaining("Word") });
    expect(await ver("otro.pdf")).toMatchObject({ error: expect.stringContaining("No encontré") });
    fetchMock.mockImplementation(async () => pdf());
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    await turno.generarLatex.execute!(fuente, contexto);
    expect(await turno.verDocumento.execute!({ archivo: "cronograma-de-obra.pdf", pregunta: "¿Qué se ve?" }, contexto)).toMatchObject({ seVe: "Es verde." });
    expect(await ver("borrador")).toMatchObject({ error: expect.stringContaining("ningún PDF") });
  });
});
