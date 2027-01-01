import { beforeEach, describe, expect, it, vi } from "vitest";

const descargarDocumento = vi.fn();
const listarCarpeta = vi.fn();
const extraerTexto = vi.fn();
vi.mock("@/lib/storage", () => ({ descargarDocumento, listarCarpeta }));
vi.mock("@/lib/documentos/extraer-texto", () => ({ extraerTexto }));
vi.mock("@/features/chat/data/buscar-proyectos-por-referencia", () => ({
  buscarProyectosPorReferencia: async () => [{ id: PROYECTO, nombre: "SENA" }],
}));

const PROYECTO = "0b8f7c1e-1111-4222-8333-444455556666";
const ID = "a35bc419-f657-4bff-9405-d67270000000";
const { archivoDelEnlace, herramientasArchivosHugo } = await import("./archivos-hugo");
const correr = (nombre: string, entrada: Record<string, unknown>) => herramientasArchivosHugo().find((h) => h.nombre === nombre)!.ejecutar(entrada, "persona-1");
const bytes = (texto: string) => new TextEncoder().encode(texto);

beforeEach(() => {
  descargarDocumento.mockReset().mockResolvedValue(bytes("x"));
  extraerTexto.mockReset().mockResolvedValue({ estado: "texto", paginas: 1, texto: "55 ítems" });
});

describe("archivoDelEnlace", () => {
  it("reconoce el enlace del chat, con o sin el Markdown y el dominio", () => {
    const esperado = { carpeta: PROYECTO, archivo: `${ID}-solicitud.pdf` };
    const ruta = `${PROYECTO}/${ID}-solicitud.pdf`;
    for (const enlace of [ruta, `/api/documentos-hugo/${ruta}`, `https://app.co/api/documentos-hugo/${ruta}?vista=1`, `[Descargar solicitud.pdf](/api/documentos-hugo/${ruta})`]) {
      expect(archivoDelEnlace(enlace), enlace).toEqual(esperado);
    }
  });

  it("no acepta otras rutas del almacén", () => {
    for (const enlace of ["solicitud.pdf", `generados/otra-persona/${ID}-a.pdf`, `${PROYECTO}/../${ID}-a.pdf`, `${PROYECTO}/${ID}-a.json`, `personal/${ID}-a.pdf.json`]) {
      expect(archivoDelEnlace(enlace), enlace).toBeNull();
    }
  });
});

describe("leerArchivoDeHugo", () => {
  it("lee el archivo del proyecto y entrega las secciones numeradas desde la fuente JSON", async () => {
    descargarDocumento.mockImplementation(async (ruta: string) =>
      bytes(
        ruta.endsWith(".json")
          ? JSON.stringify({
              formatos: ["docx"],
              documento: {
                titulo: "Solicitud",
                secciones: [
                  { encabezado: "", texto: "Introducción sin título." },
                  { encabezado: "Alcance", texto: "55 ítems.", vinetas: ["Uno"] },
                ],
              },
            })
          : "x",
      ),
    );
    const r = await correr("leerArchivoDeHugo", { archivo: `${PROYECTO}/${ID}-solicitud.docx` });
    expect(r).toContain("55 ítems");
    expect(r).toContain("=== SECCIONES PARA editarDocumento ===");
    expect(r).toContain("1. (sin título): Introducción sin título.");
    expect(r).toContain("2. Alcance: 55 ítems. [1 viñetas]");
    expect(descargarDocumento.mock.calls).toEqual([
      [`${PROYECTO}/generados/${ID}-solicitud.docx`],
      [`${PROYECTO}/generados/${ID}-solicitud.json`],
    ]);
  });

  it("un archivo personal se busca solo en la carpeta de quien pregunta", async () => {
    descargarDocumento.mockImplementation(async (ruta: string) => {
      if (ruta.endsWith(".json")) throw new Error("sin fuente");
      return bytes("x");
    });
    await correr("leerArchivoDeHugo", { archivo: `/api/documentos-hugo/personal/${ID}-carta.pdf` });
    expect(descargarDocumento.mock.calls).toEqual([
      [`generados/persona-1/${ID}-carta.pdf`],
      [`generados/persona-1/${ID}-carta.json`],
    ]);
  });

  it("de un Excel trae también las fórmulas, y sin ellas lo lee igual", async () => {
    descargarDocumento.mockImplementation(async (ruta: string) => bytes(ruta.endsWith(".json") ? "=C2*D2" : "x"));
    expect(await correr("leerArchivoDeHugo", { archivo: `${PROYECTO}/${ID}-cuadro.xlsx` })).toMatch(/55 ítems[\s\S]*=C2\*D2/);
    descargarDocumento.mockImplementation(async (ruta: string) => {
      if (ruta.endsWith(".json")) throw new Error("no existe");
      return bytes("x");
    });
    expect(await correr("leerArchivoDeHugo", { archivo: `${PROYECTO}/${ID}-cuadro.xlsx` })).toContain("55 ítems");
  });

  it("avisa si el archivo ya no está", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    descargarDocumento.mockRejectedValue(new Error("404"));
    expect(await correr("leerArchivoDeHugo", { archivo: `${PROYECTO}/${ID}-a.pdf` })).toHaveProperty("error");
  });
});

it("verArchivosDeHugo lista los entregados, el último primero, sin las fuentes ni el zip", async () => {
  const ruta = (nombre: string) => `${PROYECTO}/generados/${nombre}`;
  listarCarpeta.mockResolvedValue({
    subcarpetas: [],
    archivos: [
      { ruta: ruta(`${ID}-viejo.pdf`), creadoEn: 1, bytes: 1 },
      { ruta: ruta(`${ID}-nuevo.pdf`), creadoEn: 2, bytes: 1 },
      { ruta: ruta(`${ID}-nuevo.json`), creadoEn: 2, bytes: 1 },
      { ruta: ruta("paquete-certificados.zip"), creadoEn: 3, bytes: 1 },
    ],
  });
  expect(await correr("verArchivosDeHugo", { proyecto: "SENA" })).toMatchObject([
    { nombre: "nuevo.pdf", archivo: `${PROYECTO}/${ID}-nuevo.pdf` },
    { nombre: "viejo.pdf" },
  ]);
});
