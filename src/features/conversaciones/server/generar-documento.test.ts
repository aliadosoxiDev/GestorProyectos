import { describe, expect, it, vi } from "vitest";
import { subirArchivo } from "@/lib/storage";
import { archivoHugo, enlaceDocumento, rutaArchivo } from "../documentos";
import { documentosDelTurno, fuenteDocumento } from "./generar-documento";

vi.mock("@/lib/storage", () => ({ subirArchivo: vi.fn() }));
vi.mock("@/env", () => ({ env: { LATEX_URL: "http://localhost:8891", LATEX_TOKEN: "prueba" } }));

const PROYECTO = "6f1c2a4e-8b3d-4c5e-9f7a-1b2c3d4e5f60";

const contenido = {
  titulo: "Inversión & metas",
  secciones: [{ encabezado: "Avance", texto: "75%\n\n\\input{otro}\n\nLa obra avanza según el cronograma." }],
};

describe("documentos del turno", () => {
  it("escapa el contenido y conserva los párrafos", () => {
    const fuente = fuenteDocumento(contenido);
    expect(fuente).toContain("\\title{Inversión \\& metas}");
    expect(fuente).toContain("75\\%\n\n\\textbackslash{}input\\{otro\\}");
  });

  it.each([
    ["pdf", "application/pdf"],
    ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ] as const)("convierte la fuente y ofrece la descarga privada en %s", async (formato, mime) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("archivo", { headers: { "Content-Type": mime } }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const turno = documentosDelTurno({ usuarioId: "ana" });
      const datos = { ...contenido, formatos: [formato] };
      const salida = await turno.generarDocumento.execute!(datos, { toolCallId: "1", messages: [], context: {} });
      const [resultado] = (salida as { archivos: unknown[] }).archivos.map((a) => archivoHugo.parse(a));
      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
        principal: "documento.tex", formato, archivos: { "documento.tex": fuenteDocumento(contenido) },
      });
      expect(subirArchivo).toHaveBeenCalledWith(`generados/ana/${resultado.archivo}`, expect.any(Uint8Array), mime);
      expect(turno.conDescargas("Listo")).toContain(`[Descargar inversion-metas.${formato}](/api/documentos-hugo/personal/${resultado.archivo})`);
      expect(rutaArchivo(resultado, "otro")).not.toBe(rutaArchivo(resultado, "ana"));
      expect(rutaArchivo({ ...resultado, carpeta: PROYECTO })).toBe(`${PROYECTO}/generados/${resultado.archivo}`);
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

  it("genera los dos formatos en una sola llamada y avisa del que falla", async () => {
    const fetchMock = vi.fn(async (_url: string, init: { body: string }) =>
      JSON.parse(init.body).formato === "docx"
        ? new Response("falló", { status: 500 })
        : new Response("archivo", { headers: { "Content-Type": "application/pdf" } }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const turno = documentosDelTurno({ usuarioId: "ana" });
      const salida = await turno.generarDocumento.execute!({ ...contenido, formatos: ["pdf", "docx"] }, { toolCallId: "1", messages: [], context: {} });
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(salida).toMatchObject({ archivos: [expect.objectContaining({ carpeta: "personal" })], error: expect.stringContaining("DOCX") });
      expect(enlaceDocumento(salida)).toMatch(/^\[Descargar inversion-metas\.pdf\]/);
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
