import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { parrafosDocx } from "@/lib/documentos/docx";
import { leerLogoAliados } from "@/lib/documentos/logo-aliados";
import { subirArchivo } from "@/lib/storage";
import { archivoHugo, enlaceDocumento, rutaArchivo } from "../documentos";
import { docxHugo, trozosTexto } from "./docx-hugo";
import { documentosDelTurno, fuenteDocumento } from "./generar-documento";

vi.mock("@/lib/storage", () => ({ subirArchivo: vi.fn() }));
vi.mock("@/env", () => ({ env: { LATEX_URL: "http://localhost:8891", LATEX_TOKEN: "prueba" } }));

const PROYECTO = "6f1c2a4e-8b3d-4c5e-9f7a-1b2c3d4e5f60";

const contenido = {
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

describe("documentos del turno", () => {
  it("escapa el contenido en LaTeX, conserva los párrafos e incluye membrete, ficha, nota y tablas", () => {
    const fuente = fuenteDocumento(contenido);
    expect(fuente).toContain("Inversión \\& metas");
    expect(fuente).toContain("\\includegraphics[height=1.35cm]{aliados.png}");
    expect(fuente).toContain("ALIADOS OXI");
    expect(fuente).toContain("\\textbf{Estado actual:} 75\\% ejecutado.");
    expect(fuente).toContain("\\textbackslash{}input\\{otro\\}");
    expect(fuente).toContain("\\colorbox{hugonota}{{[}acta de inicio{]}}");
    expect(fuente).toContain("Nota para revisión.");
    expect(fuente).toContain("xltabular");
  });

  it("arma un Word estilo certificados con membrete y logo de Aliados Oxi, tablas y marcadores resaltados", async () => {
    const logo = await leerLogoAliados();
    expect(logo).not.toBeNull();
    const bytes = await docxHugo(contenido, logo);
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
    expect(await zip.file("word/_rels/header1.xml.rels")!.async("string")).toContain('Target="media/aliados.png"');
    expect(zip.file("word/media/aliados.png")).not.toBeNull();

    const pie = await zip.file("word/footer1.xml")!.async("string");
    expect(pie).toContain("Inversión &amp; metas");
    expect(pie).toContain("PAGE");

    const docXml = await zip.file("word/document.xml")!.async("string");
    expect(docXml).toContain('w:fill="FFF2CC"');
    expect(docXml).toContain('w:fill="D9E2F3"');
    expect(docXml).toContain('<w:highlight w:val="yellow"/></w:rPr><w:t xml:space="preserve">[acta de inicio]</w:t>');
  });

  it("separa negritas y marcadores sin dejar asteriscos", () => {
    expect(trozosTexto("**Rubro:** [por definir]")).toEqual([
      { texto: "Rubro:", marcador: false, negrita: true },
      { texto: " ", marcador: false },
      { texto: "[por definir]", marcador: true },
    ]);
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
      expect(cuerpo.archivos["documento.tex"]).toBe(fuenteDocumento(contenido));
      expect(typeof cuerpo.archivos["aliados.png"]).toBe("string");
      expect(cuerpo.archivos["aliados.png"].length).toBeGreaterThan(100);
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
      const datos = { formatos: ["pdf" as const], titulo: "Prueba", secciones: [{ encabezado: "", texto: "x" }] };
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

  it("muestra la descarga de los mensajes guardados con un solo archivo", () => {
    const archivo = `${PROYECTO}-informe.pdf`;
    expect(enlaceDocumento({ carpeta: "personal", archivo })).toBe(`[Descargar informe.pdf](/api/documentos-hugo/personal/${archivo})`);
    expect(enlaceDocumento({ error: "No se pudo" })).toBe("");
  });

  it("rechaza rutas ajenas a las descargas de Hugo", () => {
    expect(archivoHugo.safeParse({ carpeta: "personal", archivo: "../privado.pdf" }).success).toBe(false);
    expect(archivoHugo.safeParse({ carpeta: "..", archivo: `${PROYECTO}-x.pdf` }).success).toBe(false);
  });
});
