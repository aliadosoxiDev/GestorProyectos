import { asSchema, generateText } from "ai";
import JSZip from "jszip";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parrafosDocx } from "@/lib/documentos/docx";
import { leerLogosInstitucionales } from "@/lib/documentos/logo-aliados";
import { crearUrlDeDescarga, descargarDocumento, subirArchivo } from "@/lib/storage";
import { listarImagenesExpediente } from "../data/listar-imagenes-expediente";
import { archivoHugo, enlaceDocumento, rutaArchivo } from "../documentos";
import { docxHugo, trozosTexto } from "./docx-hugo";
import { aplicarEdicion, documentosDelTurno, fuenteDocumento } from "./generar-documento";

vi.mock("@/lib/storage", () => ({ subirArchivo: vi.fn(), descargarDocumento: vi.fn(), crearUrlDeDescarga: vi.fn() }));
vi.mock("../data/listar-imagenes-expediente", () => ({ listarImagenesExpediente: vi.fn().mockResolvedValue([]) }));
vi.mock("ai", async (original) => ({ ...(await original<typeof import("ai")>()), generateText: vi.fn() }));
vi.mock("@/lib/ai/models", () => ({ modelo: vi.fn(), muestreoDeterminista: () => ({}), modeloVision: vi.fn() }));
vi.mock("@/env", () => ({ env: { LATEX_URL: "http://localhost:8891", LATEX_TOKEN: "prueba" } }));

const PROYECTO = "6f1c2a4e-8b3d-4c5e-9f7a-1b2c3d4e5f60";

const contenido = {
  noDebeDecir: [], propuesto: [],
  titulo: "Inversión & metas",
  subtitulo: "Departamento de Risaralda",
  nota: "Validar [cifra de docentes] antes de radicar.",
  ficha: [
    { dato: "Modalidad", detalle: "OXI-R" },
    { dato: "Entidad", detalle: "Departamento de Risaralda" },
  ],
  secciones: [
    {
      encabezado: "1. Avance general",
      texto: "**Estado actual:** 75% ejecutado.\n\n\\input{otro}\n\nLa obra avanza según el cronograma y falta [acta de inicio].",
      vinetas: ["**Componente 1:** dotación TIC.", "Componente 2: conectividad."],
      tabla: {
        columnas: ["Rubro", "Valor"],
        filas: [
          ["Dotación", "$10.000"],
          ["Total", "$10.000"],
        ],
      },
    },
  ],
  firmas: [{ nombre: "[NOMBRE COMPLETO]", cargo: "Director Técnico", entidad: "Aliados Oxi" }],
};

const conInstitucionales = async () => ({ logos: await leerLogosInstitucionales(), imagenes: new Map() });

describe("entregarArchivo", () => {
  const archivo = "71b07766-9dfe-4a36-a4ed-6bcac71d2baf-simulador.xlsm";
  const pedir = async (turno: ReturnType<typeof documentosDelTurno>, nombre: string) =>
    turno.entregarArchivo.execute!({ archivo: nombre }, { toolCallId: "1", messages: [], context: {} });

  it("vuelve a ofrecer un archivo del proyecto que todavía existe", async () => {
    vi.mocked(crearUrlDeDescarga).mockResolvedValueOnce("https://firma");
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    expect(await pedir(turno, archivo)).toMatchObject({ ok: true });
    expect(turno.conDescargas("Aquí va.")).toBe(`Aquí va.\n\n[Descargar simulador.xlsm](/api/documentos-hugo/${PROYECTO}/${archivo})`);
  });

  it("no ofrece uno inventado ni uno que ya no está", async () => {
    vi.mocked(crearUrlDeDescarga).mockRejectedValueOnce(new Error("no existe"));
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    expect(await pedir(turno, archivo)).toHaveProperty("error");
    expect(await pedir(turno, "simulador.xlsm")).toHaveProperty("error");
    expect(turno.hayDescargas()).toBe(false);
  });
});

describe("documentos del turno", () => {
  it("escapa el contenido en LaTeX, conserva los párrafos e incluye membrete, ficha, nota y tablas", async () => {
    const fuente = fuenteDocumento(contenido, await conInstitucionales());
    expect(fuente).toContain("Inversión \\& metas");
    expect(fuente).toContain("\\includegraphics[height=1.35cm,width=4cm,keepaspectratio]{aliados.png}");
    expect(fuente).toContain("\\includegraphics[height=1.35cm,width=4cm,keepaspectratio]{smp.png}");
    expect(fuente).toContain("\\definecolor{hugotabla}{HTML}{E5E7EB}");
    expect(fuente).toContain("\\definecolor{hugotablatext}{HTML}{000000}");
    expect(fuente).toContain("ALIADOS OXI");
    expect(fuente).toContain("\\textbf{Estado actual:} 75\\% ejecutado.");
    expect(fuente).toContain("\\textbackslash{}input\\{otro\\}");
    expect(fuente).toContain("\\colorbox{hugonota}{{[}acta de inicio{]}}");
    expect(fuente).toContain("Nota para revisión.");
    expect(fuente).toContain("xltabular");
  });

  it("arma un Word estilo certificados con membrete, logos institucionales, tablas grises y marcadores resaltados", async () => {
    const bytes = await docxHugo(contenido, await conInstitucionales());
    const textos = (await parrafosDocx(bytes)).map((p) => p.texto);
    expect(textos).toEqual(
      expect.arrayContaining([
        "Inversión & metas",
        "Departamento de Risaralda",
        "Modalidad",
        "OXI-R",
        "1. Avance general",
        "Estado actual: 75% ejecutado.",
        "Total",
        "[NOMBRE COMPLETO]",
      ]),
    );

    const zip = await JSZip.loadAsync(bytes);
    const encabezado = await zip.file("word/header1.xml")!.async("string");
    expect(encabezado).toContain("ALIADOS OXI");
    expect(encabezado).toContain("Obras por Impuestos");
    expect(encabezado).toContain('r:embed="rIdLogo1"');
    expect(encabezado).toContain('r:embed="rIdLogo2"');
    const rels = await zip.file("word/_rels/header1.xml.rels")!.async("string");
    expect(rels).toContain('Target="media/aliados.png"');
    expect(rels).toContain('Target="media/smp.png"');
    expect(zip.file("word/media/aliados.png")).not.toBeNull();
    expect(zip.file("word/media/smp.png")).not.toBeNull();

    const pie = await zip.file("word/footer1.xml")!.async("string");
    expect(pie).toContain("Inversión &amp; metas");
    expect(pie).toContain("PAGE");

    const docXml = await zip.file("word/document.xml")!.async("string");
    expect(docXml).toContain('w:fill="FFF2CC"');
    expect(docXml).toContain('w:fill="E5E7EB"');
    expect(docXml).toContain('<w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">[acta de inicio]</w:t>');
  });

  it("separa negritas y marcadores sin dejar asteriscos", () => {
    expect(trozosTexto("**Rubro:** [por definir]")).toEqual([
      { texto: "Rubro:", marcador: false, negrita: true },
      { texto: " ", marcador: false },
      { texto: "[por definir]", marcador: true },
    ]);
  });

  it("quita rayas largas y semirrayas en PDF y Word", async () => {
    const conRayas = {
      ...contenido,
      secciones: [
        {
          encabezado: "1. Componentes — resumen",
          texto: "Equipos actualizados —10.627 con obsolescencia—; perfiles 20–40 Mbps.",
          tabla: {
            columnas: ["Componente", "Producto MGA"],
            filas: [["Conectividad", "2201050 — Servicio de accesibilidad"]],
          },
        },
      ],
    };
    const fuente = fuenteDocumento(conRayas);
    expect(fuente).toContain("1. Componentes, resumen");
    expect(fuente).toContain("Equipos actualizados (10.627 con obsolescencia); perfiles 20-40 Mbps.");
    expect(fuente).toContain("2201050: Servicio de accesibilidad");
    expect(fuente).not.toMatch(/[—–]/);

    const textos = (await parrafosDocx(await docxHugo(conRayas))).map((p) => p.texto);
    expect(textos).toContain("1. Componentes, resumen");
    expect(textos).toContain("Equipos actualizados (10.627 con obsolescencia); perfiles 20-40 Mbps.");
    expect(textos).toContain("2201050: Servicio de accesibilidad");
  });

  it("compila PDF con el logo de Aliados Oxi en el servicio LaTeX", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("pdf-bytes", { headers: { "Content-Type": "application/pdf" } }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const turno = documentosDelTurno({ usuarioId: "ana" });
      const salida = await turno.generarDocumento.execute!({ ...contenido, formatos: ["pdf"] }, { toolCallId: "1", messages: [], context: {} });
      const [resultado] = (salida as { archivos: unknown[] }).archivos.map((a) => archivoHugo.parse(a));
      const cuerpo = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(cuerpo.principal).toBe("documento.tex");
      expect(cuerpo.formato).toBe("pdf");
      expect(cuerpo.archivos["documento.tex"]).toBe(fuenteDocumento(contenido, await conInstitucionales()));
      expect(typeof cuerpo.archivos["aliados.png"]).toBe("string");
      expect(cuerpo.archivos["aliados.png"].length).toBeGreaterThan(100);
      expect(typeof cuerpo.archivos["smp.png"]).toBe("string");
      expect(cuerpo.archivos["smp.png"].length).toBeGreaterThan(100);
      expect(subirArchivo).toHaveBeenCalledWith(`generados/ana/${resultado.archivo}`, expect.any(Uint8Array), "application/pdf");
      expect(turno.conDescargas("Listo")).toContain(`[Descargar inversion-metas.pdf](/api/documentos-hugo/personal/${resultado.archivo})`);
      expect(rutaArchivo(resultado, "otro")).not.toBe(rutaArchivo(resultado, "ana"));
      expect(rutaArchivo({ ...resultado, carpeta: PROYECTO })).toBe(`${PROYECTO}/generados/${resultado.archivo}`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("genera DOCX directamente en OOXML sin depender de Pandoc", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    try {
      const turno = documentosDelTurno({ usuarioId: "ana" });
      const salida = await turno.generarDocumento.execute!({ ...contenido, formatos: ["docx"] }, { toolCallId: "1", messages: [], context: {} });
      const [resultado] = (salida as { archivos: unknown[] }).archivos.map((a) => archivoHugo.parse(a));
      expect(fetchMock).not.toHaveBeenCalled();
      expect(subirArchivo).toHaveBeenCalledWith(
        `generados/ana/${resultado.archivo}`,
        expect.any(Uint8Array),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      );
      expect(turno.conDescargas("Listo")).toContain(`[Descargar inversion-metas.docx](/api/documentos-hugo/personal/${resultado.archivo})`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("no genera un documento sin contenido", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    try {
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      const datos = { formatos: ["pdf" as const], noDebeDecir: [], propuesto: [], titulo: "Prueba", secciones: [{ encabezado: "", texto: "x" }] };
      const salida = await turno.generarDocumento.execute!(datos, { toolCallId: "1", messages: [], context: {} });
      expect(salida).toMatchObject({ archivos: [], error: expect.stringContaining("no tiene contenido") });
      expect(fetchMock).not.toHaveBeenCalled();
      expect(turno.hayDescargas()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("guarda los archivos de los hilos con el proyecto", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("archivo", { headers: { "Content-Type": "application/pdf" } })));
    try {
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      const salida = await turno.generarDocumento.execute!({ ...contenido, formatos: ["pdf"] }, { toolCallId: "1", messages: [], context: {} });
      const { archivo } = archivoHugo.parse((salida as { archivos: unknown[] }).archivos[0]);
      expect(subirArchivo).toHaveBeenCalledWith(`${PROYECTO}/generados/${archivo}`, expect.any(Uint8Array), "application/pdf");
      expect(turno.conDescargas("")).toBe(`[Descargar inversion-metas.pdf](/api/documentos-hugo/${PROYECTO}/${archivo})`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("genera los dos formatos en una sola llamada y avisa si PDF falla", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("falló", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const turno = documentosDelTurno({ usuarioId: "ana" });
      const salida = await turno.generarDocumento.execute!({ ...contenido, formatos: ["pdf", "docx"] }, { toolCallId: "1", messages: [], context: {} });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(salida).toMatchObject({ archivos: [expect.objectContaining({ carpeta: "personal" })], error: expect.stringContaining("PDF") });
      expect(enlaceDocumento(salida)).toMatch(/^\[Descargar inversion-metas\.docx\]/);
      expect(turno.hayDescargas()).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("entrega el Word si se pidió solo PDF y el compilador falla", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("falló", { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const turno = documentosDelTurno({ usuarioId: "ana" });
      const salida = await turno.generarDocumento.execute!({ ...contenido, formatos: ["pdf"] }, { toolCallId: "1", messages: [], context: {} });
      expect(enlaceDocumento(salida)).toMatch(/^\[Descargar inversion-metas\.docx\]/);
      expect(salida).toMatchObject({ error: expect.stringContaining("Quedó en Word") });
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it("no deja salir un comentario interno, salvo en un documento interno", async () => {
    const turno = documentosDelTurno({ usuarioId: "ana" });
    const datos = { ...contenido, formatos: ["docx" as const], secciones: [{ encabezado: "Alertas", texto: "La gerencia debe quedar fortalecida en equipo. Este comentario es interno." }] };
    const externo = await turno.generarDocumento.execute!(datos, { toolCallId: "1", messages: [], context: {} });
    expect(externo).toMatchObject({ archivos: [], error: expect.stringContaining("comentario interno") });
    const interno = await turno.generarDocumento.execute!({ ...datos, para: "interno" }, { toolCallId: "2", messages: [], context: {} });
    expect(interno).toMatchObject({ archivos: [expect.anything()] });
  });

  it("no genera un documento que todavía dice lo que pidieron quitar, y no guarda esa lista", async () => {
    const turno = documentosDelTurno({ usuarioId: "ana" });
    const datos = { ...contenido, formatos: ["docx" as const], noDebeDecir: ["10 municipios", "director técnico"] };
    const sigue = await turno.generarDocumento.execute!(datos, { toolCallId: "1", messages: [], context: {} });
    expect(sigue).toMatchObject({ archivos: [], error: expect.stringContaining("«director técnico» en «Director Técnico»") });
    expect((sigue as { error: string }).error).not.toContain("10 municipios");
    expect(subirArchivo).not.toHaveBeenCalled();

    const limpio = await turno.generarDocumento.execute!({ ...datos, firmas: [] }, { toolCallId: "2", messages: [], context: {} });
    expect(limpio).toMatchObject({ archivos: [expect.anything()] });
    const fuente = vi.mocked(subirArchivo).mock.calls.find(([ruta]) => ruta.endsWith(".json"))!;
    expect(new TextDecoder().decode(fuente[1] as Uint8Array)).not.toContain("noDebeDecir");
  });

  it("le pide siempre al modelo la lista de lo que no debe decir, y no devuelve la llamada si falta", async () => {
    const esquema = asSchema(documentosDelTurno({ usuarioId: "ana" }).generarDocumento.inputSchema);
    expect((await esquema.jsonSchema).required).toContain("noDebeDecir");
    expect(await esquema.validate!({ ...contenido, noDebeDecir: undefined })).toMatchObject({ success: true, value: { noDebeDecir: [] } });
  });

  it("muestra lo que Hugo puso por su criterio, sin repetir lo que el equipo ya vio ni lo que se quitó", async () => {
    const guardado = new Map<string, Uint8Array>();
    vi.mocked(subirArchivo).mockImplementation(async (ruta, bytes) => void guardado.set(ruta, bytes));
    vi.mocked(descargarDocumento).mockImplementation(async (ruta) => new Uint8Array(guardado.get(ruta)!));
    const opciones = { toolCallId: "1", messages: [], context: {} };
    const experiencia = "Cinco años de experiencia en estudios sísmicos";
    const poliza = "Póliza de seriedad del 10 %";
    const seccion = (vinetas: string[]) => ({ encabezado: "Condiciones", texto: "La oferta debe traer lo que sigue para poder compararla.", vinetas });
    const datos = { titulo: "Solicitud", formatos: ["docx" as const], noDebeDecir: [], secciones: [seccion([experiencia, poliza])] };

    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const primera = await turno.generarDocumento.execute!({ ...datos, propuesto: [experiencia, poliza] }, opciones);
    expect(primera).toMatchObject({ propuesto: [experiencia, poliza] });
    expect(turno.conDescargas("Listo.")).toMatch(/^Listo\.\n\n\*\*Esto lo propuse yo[^]*- Cinco años[^]*- Póliza[^]*\n\n\[Descargar/);

    // Otro día quitan la póliza: no se repite la experiencia, y sigue guardada por si preguntan de dónde salió.
    const { archivo } = archivoHugo.parse((primera as { archivos: unknown[] }).archivos[0]);
    const otroDia = documentosDelTurno({ proyectoId: PROYECTO });
    const plazo = "Entrega en 30 días";
    const editada = await otroDia.editarDocumento.execute!({ archivo, propuesto: [plazo], secciones: [{ accion: "reemplazar", posicion: 1, seccion: seccion([experiencia, plazo]) }] }, opciones);
    expect(editada).toMatchObject({ propuesto: [plazo] });
    expect(otroDia.conDescargas("Listo.")).not.toContain("Cinco años");
    const nueva = archivoHugo.parse((editada as { archivos: unknown[] }).archivos[0]).archivo;
    expect(await otroDia.leerDocumentoGenerado.execute!({ archivo: nueva }, opciones)).toMatchObject({ propuesto: [experiencia, plazo] });

    // Uno para el equipo no lleva la nota.
    const interno = documentosDelTurno({ proyectoId: PROYECTO });
    await interno.generarDocumento.execute!({ ...datos, para: "interno", propuesto: [experiencia] }, opciones);
    expect(interno.conDescargas("Listo.")).not.toContain("propuse");
  });

  it("avisa si un documento para afuera nombra los archivos del equipo o deja datos sin cerrar", async () => {
    const original = { nombre: "SENA/06a. Cotización.pdf", storagePath: "x", mimeType: "application/pdf", tamanoBytes: 1 };
    const turno = documentosDelTurno({ proyectoId: PROYECTO }, { originales: [original] });
    const datos = { ...contenido, formatos: ["docx" as const], secciones: [{ encabezado: "Áreas", texto: "Reemplazan las de la cotización 06a. Forma de pago: por definir con el SENA." }] };
    const opciones = { toolCallId: "1", messages: [], context: {} };
    const externo = await turno.generarDocumento.execute!(datos, opciones);
    expect(externo).toMatchObject({ archivos: [expect.anything()], aviso: expect.stringMatching(/no conoce: «[^»]*06a[^]*sin cerrar: «[^»]*por definir/) });
    expect(((await turno.generarDocumento.execute!({ ...datos, para: "interno" }, opciones)) as { aviso?: string }).aviso ?? "").not.toMatch(/06a|sin cerrar/);
  });

  it("reparte todo el ancho de la página entre las columnas de una tabla", () => {
    const partes = [...fuenteDocumento(contenido).matchAll(/begin\{xltabular\}.*/g)].map((m) => [...m[0].matchAll(/[LR]\{([\d.]+)\}/g)].map((c) => Number(c[1])));
    expect(partes).toHaveLength(2);
    for (const p of partes) expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(p.length, 2);
  });

  it("deja solo la última versión de un documento que Hugo rehízo en el mismo turno", async () => {
    const turno = documentosDelTurno({ usuarioId: "ana" });
    const llamar = () => turno.generarDocumento.execute!({ ...contenido, formatos: ["docx"] }, { toolCallId: "1", messages: [], context: {} });
    await llamar();
    const segunda = await llamar();
    const { archivo } = archivoHugo.parse((segunda as { archivos: unknown[] }).archivos[0]);
    expect(turno.conDescargas("")).toBe(`[Descargar inversion-metas.docx](/api/documentos-hugo/personal/${archivo})`);
  });

  it("no duplica los enlaces si Hugo los escribió en su respuesta", async () => {
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const salida = await turno.generarDocumento.execute!({ ...contenido, formatos: ["docx"] }, { toolCallId: "1", messages: [], context: {} });
    const { archivo } = archivoHugo.parse((salida as { archivos: unknown[] }).archivos[0]);
    const textoDelModelo = [
      "Ficha actualizada en Word.",
      "",
      `[Descargar inversion-metas.docx](/api/documentos-hugo/${PROYECTO}/${archivo})`,
      `- [Descargar inversion-metas.docx](/api/documentos-hugo/${PROYECTO}/${PROYECTO}-inversion-metas.docx)`,
    ].join("\n");

    expect(turno.conDescargas(textoDelModelo)).toBe(
      `Ficha actualizada en Word.\n\n[Descargar inversion-metas.docx](/api/documentos-hugo/${PROYECTO}/${archivo})`,
    );
  });

  it("conserva los enlaces del texto cuando en el turno no se generaron documentos", () => {
    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const texto = `Aquí está de nuevo:\n\n[Descargar informe.pdf](/api/documentos-hugo/${PROYECTO}/${PROYECTO}-informe.pdf)`;
    expect(turno.conDescargas(texto)).toBe(texto);
  });

  it("muestra la descarga de los mensajes guardados con un solo archivo", () => {
    const archivo = `${PROYECTO}-informe.pdf`;
    expect(enlaceDocumento({ carpeta: "personal", archivo })).toBe(`[Descargar informe.pdf](/api/documentos-hugo/personal/${archivo})`);
    expect(enlaceDocumento({ error: "No se pudo" })).toBe("");
  });

  it("rechaza rutas ajenas a las descargas de Hugo", () => {
    expect(archivoHugo.safeParse({ carpeta: "personal", archivo: "../privado.pdf" }).success).toBe(false);
    expect(archivoHugo.safeParse({ carpeta: "..", archivo: `${PROYECTO}-x.pdf` }).success).toBe(false);
  });

  describe("logos, diseño y edición", () => {
    const PNG = new Uint8Array(readFileSync("src/lib/documentos/aliados.png"));
    const imagen = (nombre: string) => ({ nombre, mimeType: "image/png", storagePath: `${PROYECTO}/${nombre}`, tamanoBytes: PNG.length });
    /** Storage en memoria: lo que se sube se puede volver a descargar. */
    const guardado = new Map<string, Uint8Array>();

    beforeEach(() => {
      guardado.clear();
      vi.mocked(listarImagenesExpediente).mockResolvedValue([imagen("Logo Hitachi.png"), imagen("Foto sede Guática.png")]);
      vi.mocked(subirArchivo).mockImplementation(async (ruta, bytes) => {
        guardado.set(ruta, bytes);
      });
      vi.mocked(descargarDocumento).mockImplementation(async (ruta) => {
        if (ruta.startsWith(`${PROYECTO}/`) && !ruta.includes("/generados/")) return PNG;
        const bytes = guardado.get(ruta);
        if (!bytes) throw new Error("no existe");
        return new Uint8Array(bytes);
      });
    });

    afterEach(() => {
      vi.mocked(listarImagenesExpediente).mockResolvedValue([]);
      vi.mocked(subirArchivo).mockReset();
      vi.mocked(descargarDocumento).mockReset();
    });

    it("pone los logos del expediente junto a los institucionales y el nombre de la unión temporal en el Word", async () => {
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      const salida = await turno.generarDocumento.execute!(
        { ...contenido, formatos: ["docx"], membrete: { entidad: "UNIÓN TEMPORAL ALIADOS OXI SMP" } },
        { toolCallId: "1", messages: [], context: {} },
      );
      const { archivo } = archivoHugo.parse((salida as { archivos: unknown[] }).archivos[0]);
      const zip = await JSZip.loadAsync(guardado.get(`${PROYECTO}/generados/${archivo}`)!);
      const encabezado = await zip.file("word/header1.xml")!.async("string");
      expect(encabezado).toContain("UNIÓN TEMPORAL ALIADOS OXI SMP");
      expect(encabezado).toContain('r:embed="rIdLogo2"');
      expect(encabezado).toContain('r:embed="rIdLogo3"');
      expect(zip.file("word/media/smp.png")).not.toBeNull();
      expect(zip.file("word/media/logo3.png")).not.toBeNull();
      expect(guardado.has(`${PROYECTO}/generados/${archivo.replace(/\.docx$/, ".json")}`)).toBe(true);
    });

    it("pone en el Word la gráfica que hizo el código, no la entrega suelta y la conserva al editar otro día", async () => {
      const grafica = `${PROYECTO}-matricula-rural.png`;
      guardado.set(`${PROYECTO}/generados/${grafica}`, PNG);
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      turno.agregarDescargas([{ carpeta: PROYECTO, archivo: grafica }]);
      const secciones = [{ ...contenido.secciones[0], imagen: { nombre: "Matrícula rural.png" }, textoDespues: "Explicación de la gráfica." }];
      const opciones = { toolCallId: "1", messages: [], context: {} };
      const salida = await turno.generarDocumento.execute!({ ...contenido, secciones, formatos: ["docx"] }, opciones);
      const { archivo } = archivoHugo.parse((salida as { archivos: unknown[] }).archivos[0]);
      expect(turno.conDescargas("")).not.toContain(".png");

      const otroDia = documentosDelTurno({ proyectoId: PROYECTO });
      const editado = await otroDia.editarDocumento.execute!({ archivo, titulo: "Otro título" }, opciones);
      expect(editado).not.toHaveProperty("error");
      const nuevo = archivoHugo.parse((editado as { archivos: unknown[] }).archivos[0]);
      const zip = await JSZip.loadAsync(guardado.get(`${PROYECTO}/generados/${nuevo.archivo}`)!);
      expect(await zip.file("word/document.xml")!.async("string")).toMatch(/<pic:pic[\s\S]*Explicación de la gráfica/);
    });

    it("compila el PDF horizontal, con otros colores, el logo elegido y una imagen en la sección", async () => {
      const fetchMock = vi.fn().mockResolvedValue(new Response("pdf", { headers: { "Content-Type": "application/pdf" } }));
      vi.stubGlobal("fetch", fetchMock);
      try {
        const turno = documentosDelTurno({ proyectoId: PROYECTO });
        const secciones = [{ ...contenido.secciones[0], imagen: { nombre: "foto sede guatica", pie: "Sede rural" } }];
        await turno.generarDocumento.execute!(
          { ...contenido, secciones, formatos: ["pdf"], orientacion: "horizontal", color: "#1F6F43", colorTabla: "#4B5563", membrete: { logos: ["Hitachi"] } },
          { toolCallId: "1", messages: [], context: {} },
        );
        const { archivos } = JSON.parse(fetchMock.mock.calls[0][1].body);
        expect(Object.keys(archivos).sort()).toEqual(["aliados.png", "documento.tex", "imagen1.png", "logo3.png", "smp.png"]);
        const fuente: string = archivos["documento.tex"];
        expect(fuente).toContain("letterpaper,landscape,");
        expect(fuente).toContain("\\definecolor{hugonoche}{HTML}{1F6F43}");
        expect(fuente).toContain("\\definecolor{hugotabla}{HTML}{4B5563}");
        expect(fuente).toContain("\\definecolor{hugotablatext}{HTML}{FFFFFF}");
        expect(fuente).toContain("{imagen1.png}");
        expect(fuente).toContain("Sede rural");
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("no genera nada si falta un logo y dice cuáles imágenes hay", async () => {
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      const salida = await turno.generarDocumento.execute!(
        { ...contenido, formatos: ["docx"], membrete: { logos: ["Logo Inexistente"] } },
        { toolCallId: "1", messages: [], context: {} },
      );
      expect(salida).toMatchObject({ archivos: [], error: expect.stringContaining("Logo Hitachi.png") });
      expect(subirArchivo).not.toHaveBeenCalled();
    });

    it("cambia un documento generado sin reescribirlo y conserva lo demás", async () => {
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      const primera = await turno.generarDocumento.execute!({ ...contenido, formatos: ["docx"] }, { toolCallId: "1", messages: [], context: {} });
      const { archivo } = archivoHugo.parse((primera as { archivos: unknown[] }).archivos[0]);

      const salida = await turno.editarDocumento.execute!(
        {
          archivo: `/api/documentos-hugo/${PROYECTO}/${archivo}`,
          membrete: { entidad: "UT ALIADOS OXI SMP" },
          colorTabla: "#D9E2F3",
          nota: "",
          secciones: [{ accion: "insertar", posicion: 2, seccion: { encabezado: "2. Contacto", texto: "Equipo de la unión temporal." } }],
        },
        { toolCallId: "2", messages: [], context: {} },
      );
      const [nuevo] = (salida as { archivos: unknown[] }).archivos.map((a) => archivoHugo.parse(a));
      expect(nuevo.archivo).not.toBe(archivo);
      expect(nuevo.archivo.endsWith(".docx")).toBe(true);

      const leido = await turno.leerDocumentoGenerado.execute!({ archivo: nuevo.archivo }, { toolCallId: "3", messages: [], context: {} });
      expect(leido).toMatchObject({
        titulo: contenido.titulo,
        membrete: { entidad: "UT ALIADOS OXI SMP" },
        colorTabla: "#D9E2F3",
        secciones: [{ posicion: 1, encabezado: "1. Avance general" }, { posicion: 2, encabezado: "2. Contacto" }],
      });
      expect(leido).not.toHaveProperty("nota");
    });

    it("al cambiar un documento revisa también lo que no se tocó", async () => {
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      const primera = await turno.generarDocumento.execute!({ ...contenido, formatos: ["docx"] }, { toolCallId: "1", messages: [], context: {} });
      const { archivo } = archivoHugo.parse((primera as { archivos: unknown[] }).archivos[0]);
      const cambio = { archivo, ficha: [{ dato: "Avance", detalle: "80% ejecutado" }], noDebeDecir: ["75% ejecutado"] };
      const salida = await turno.editarDocumento.execute!(cambio, { toolCallId: "2", messages: [], context: {} });
      expect(salida).toMatchObject({ archivos: [], error: expect.stringContaining("75% ejecutado") });
    });

    it("avisa si el documento no tiene contenido guardado", async () => {
      const turno = documentosDelTurno({ proyectoId: PROYECTO });
      const salida = await turno.editarDocumento.execute!({ archivo: `${PROYECTO}-viejo.pdf`, titulo: "Otro" }, { toolCallId: "1", messages: [], context: {} });
      expect(salida).toMatchObject({ archivos: [], error: expect.stringContaining("Genéralo de nuevo") });
    });
  });

  it("aplica los cambios de secciones en orden y rechaza posiciones que no existen", () => {
    const base = { titulo: "T", secciones: [{ encabezado: "A", texto: "a" }, { encabezado: "B", texto: "b" }] };
    const nueva = { encabezado: "C", texto: "c" };
    const r = aplicarEdicion(base, {
      secciones: [
        { accion: "eliminar", posicion: 1 },
        { accion: "insertar", posicion: 2, seccion: nueva },
      ],
    });
    expect("error" in r ? r.error : r.secciones.map((x) => x.encabezado)).toEqual(["B", "C"]);
    expect(aplicarEdicion(base, { secciones: [{ accion: "reemplazar", posicion: 5, seccion: nueva }] })).toMatchObject({ error: expect.stringContaining("No hay sección 5") });
    expect(aplicarEdicion(base, { secciones: [{ accion: "eliminar", posicion: 1 }, { accion: "eliminar", posicion: 1 }] })).toMatchObject({ error: expect.stringContaining("sin secciones") });
  });
});

describe("el repaso de un documento que se cambia", () => {
  const seccion = { encabezado: "1. Datos generales", texto: "", tabla: { columnas: ["Dato", "Detalle"], filas: [["Proyecto", "CDITI"], ["Predio", "Diagonal 27A"], ["Fuente", "Areas.261210.xlsx"], ["Plazo", "120 días"]] } };
  const opciones = { toolCallId: "1", messages: [], context: {} };
  const preparar = () => {
    const guardado = new Map<string, Uint8Array>();
    vi.mocked(subirArchivo).mockImplementation(async (ruta, bytes) => void guardado.set(ruta, bytes));
    vi.mocked(descargarDocumento).mockImplementation(async (ruta) => new Uint8Array(guardado.get(ruta)!));
    const guardar = (archivo: string, documento: object) =>
      guardado.set(`${PROYECTO}/generados/${archivo.replace(/\.\w+$/, ".json")}`, new TextEncoder().encode(JSON.stringify({ formatos: ["docx"], documento })));
    return guardar;
  };

  it("dice qué cambió, qué sigue igual, qué quedó repetido y qué archivos nombra", async () => {
    const archivo = "71b07766-9dfe-4a36-a4ed-6bcac71d2baf-solicitud.docx";
    preparar()(archivo, { para: "externo", titulo: "Solicitud", secciones: [seccion] });
    const ficha = seccion.tabla.filas.map(([dato, detalle]) => ({ dato, detalle: dato === "Fuente" ? "Excel anexo" : detalle }));
    const salida = await documentosDelTurno({ proyectoId: PROYECTO }).editarDocumento.execute!({ archivo, ficha }, opciones);
    expect(salida).toMatchObject({ cambios: ["se agregó la tabla ficha del inicio"], sinCambios: ["1. Datos generales"] });
    expect(salida).toHaveProperty("aviso", expect.stringContaining("repiten los mismos datos"));
    expect(salida).toHaveProperty("aviso", expect.stringContaining("Areas.261210.xlsx"));
  });

  it("avisa que hay otra versión más reciente, con sus secciones", async () => {
    const viejo = "11111111-9dfe-4a36-a4ed-6bcac71d2baf-prepliego-estudios-y-disenos-cditi-sena.docx";
    const nuevo = "22222222-9dfe-4a36-a4ed-6bcac71d2baf-solicitud-estudios-y-disenos-cditi-sena.docx";
    const guardar = preparar();
    guardar(viejo, { titulo: "Prepliego", secciones: [seccion] });
    guardar(nuevo, { titulo: "Solicitud", secciones: [{ encabezado: "4. Condiciones de la propuesta", texto: "Vigencia mínima de 12 meses." }] });
    const turno = documentosDelTurno({ proyectoId: PROYECTO }, { conversado: [`Listo ${viejo}`, `Listo ${nuevo}`] });
    for (const salida of [
      await turno.leerDocumentoGenerado.execute!({ archivo: viejo }, opciones),
      await turno.editarDocumento.execute!({ archivo: viejo, titulo: "Solicitud de cotización" }, opciones),
    ]) {
      expect(salida).toHaveProperty("aviso", expect.stringContaining(nuevo));
      expect(salida).toHaveProperty("aviso", expect.stringContaining("4. Condiciones de la propuesta"));
    }
    expect(await turno.leerDocumentoGenerado.execute!({ archivo: nuevo }, opciones)).not.toHaveProperty("aviso");
  });
});

describe("un documento que Hugo escribió sin tildes", () => {
  it("sale corregido, y su fuente también, aunque el defecto venga de antes", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const guardado = new Map<string, Uint8Array>();
    vi.mocked(subirArchivo).mockImplementation(async (ruta, bytes) => void guardado.set(ruta, bytes));
    vi.mocked(descargarDocumento).mockImplementation(async (ruta) => new Uint8Array(guardado.get(ruta)!));
    const base = "71b07766-9dfe-4a36-a4ed-6bcac71d2baf-prepliego";
    const viejo = { titulo: "Prepliego de diseños", secciones: [{ encabezado: "Areas", texto: "Los disenios de cada area y su comparacion, con el valor por item." }] };
    guardado.set(`${PROYECTO}/generados/${base}.json`, new TextEncoder().encode(JSON.stringify({ formatos: ["docx"], documento: viejo })));
    vi.mocked(generateText).mockImplementationOnce(async ({ prompt }) => ({
      output: { textos: JSON.parse(prompt as string).map(({ n, texto }: { n: number; texto: string }) => ({ n, texto: texto.replace("Areas", "Áreas").replace("disenios", "diseños").replace("area ", "área ").replace("comparacion", "comparación").replace("item", "ítem") })) },
    }) as never);

    const turno = documentosDelTurno({ proyectoId: PROYECTO });
    const salida = await turno.editarDocumento.execute!({ archivo: `${base}.docx`, subtitulo: "SENA" }, { toolCallId: "1", messages: [], context: {} });
    const { archivo } = archivoHugo.parse((salida as { archivos: unknown[] }).archivos[0]);
    const textos = (await parrafosDocx(guardado.get(`${PROYECTO}/generados/${archivo}`)!)).map((p) => p.texto);
    expect(textos).toEqual(expect.arrayContaining(["Áreas", "Los diseños de cada área y su comparación, con el valor por ítem."]));
    expect(new TextDecoder().decode(guardado.get(`${PROYECTO}/generados/${archivo.replace(".docx", ".json")}`)!)).toContain("diseños de cada área");
  });
});
