import * as XLSX from "xlsx";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { MIME_EXCEL } from "@/lib/documentos/texto-office";

const mocks = vi.hoisted(() => ({
  crearUrlDeVista: vi.fn(async (path: string) => `https://storage.local/vista/${path}`),
  crearUrlDeDescarga: vi.fn(async (path: string, nombre: string) => `https://storage.local/descarga/${path}?d=${nombre}`),
  descargarDocumento: vi.fn(async () => new Uint8Array()),
  extraerYGuardar: vi.fn(async () => ({ estado: "texto" as const, paginas: 2, texto: "Texto extraído" })),
}));

vi.mock("@/lib/storage", () => ({
  crearUrlDeVista: mocks.crearUrlDeVista,
  crearUrlDeDescarga: mocks.crearUrlDeDescarga,
  descargarDocumento: mocks.descargarDocumento,
}));

vi.mock("./textos-expediente", () => ({
  extraerYGuardar: mocks.extraerYGuardar,
}));

import { textoParaVisor, vistaDocumentoExpediente } from "./vista-documento";

describe("vistaDocumentoExpediente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("redirige PDF e imágenes a una URL firmada de vista", async () => {
    const pdf = await vistaDocumentoExpediente({
      storagePath: "p1/guia.pdf",
      nombre: "guia.pdf",
      mimeType: "application/pdf",
    });
    const png = await vistaDocumentoExpediente({
      storagePath: "p1/plano.png",
      nombre: "plano.png",
      mimeType: "image/png",
    });

    expect(pdf).toEqual({ redirigir: "https://storage.local/vista/p1/guia.pdf" });
    expect(png).toEqual({ redirigir: "https://storage.local/vista/p1/plano.png" });
    expect(mocks.descargarDocumento).not.toHaveBeenCalled();
  });

  it("convierte hojas visibles de Excel a HTML con CSP restrictiva y omite hojas ocultas", async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Item", "Valor"], ["Dotación", 100]]), "Presupuesto");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Interno"]]), "Oculta");
    wb.Workbook = { Sheets: [{ name: "Presupuesto", Hidden: 0 }, { name: "Oculta", Hidden: 1 }] };
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    mocks.descargarDocumento.mockResolvedValueOnce(new Uint8Array(buffer));

    const vista = await vistaDocumentoExpediente({
      storagePath: "p1/cuadros.xlsx",
      nombre: "cuadros.xlsx",
      mimeType: MIME_EXCEL,
    });

    expect("respuesta" in vista).toBe(true);
    if (!("respuesta" in vista)) return;
    expect(vista.respuesta.status).toBe(200);
    expect(vista.respuesta.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
    const html = await vista.respuesta.text();
    expect(html).toContain("Presupuesto");
    expect(html).toContain("Dotación");
    expect(html).not.toContain("Oculta");
  });

  it("escapa HTML en archivos de texto plano", async () => {
    mocks.descargarDocumento.mockResolvedValueOnce(new TextEncoder().encode("<script>alert(1)</script>"));

    const vista = await vistaDocumentoExpediente({
      storagePath: "p1/notas.txt",
      nombre: "notas.txt",
      mimeType: "text/plain",
    });

    expect("respuesta" in vista).toBe(true);
    if (!("respuesta" in vista)) return;
    const html = await vista.respuesta.text();
    expect(html).not.toContain("<script>");
    expect(html).toContain("&#60;script&#62;alert(1)&#60;/script&#62;");
  });

  it("conserva tildes y eñes en CSV codificados en Windows-1252", async () => {
    // "Ítem,Año\nDotación,2026" en Windows-1252 (0xCD = Í, 0xF1 = ñ, 0xF3 = ó)
    const bytes = new Uint8Array([
      0xcd, 0x74, 0x65, 0x6d, 0x2c, 0x41, 0xf1, 0x6f, 0x0a, 0x44, 0x6f, 0x74, 0x61, 0x63, 0x69, 0xf3, 0x6e, 0x2c, 0x32,
      0x30, 0x32, 0x36,
    ]);
    mocks.descargarDocumento.mockResolvedValueOnce(bytes);

    const vista = await vistaDocumentoExpediente({
      storagePath: "p1/presupuesto.csv",
      nombre: "presupuesto.csv",
      mimeType: "text/csv",
    });

    expect("respuesta" in vista).toBe(true);
    if (!("respuesta" in vista)) return;
    const html = await vista.respuesta.text();
    expect(html).toContain("Ítem");
    expect(html).toContain("Año");
    expect(html).toContain("Dotación");
  });

  it("responde 415 para formatos sin vista previa y 500 si Storage falla", async () => {
    const noSoportado = await vistaDocumentoExpediente({
      storagePath: "p1/archivo.zip",
      nombre: "archivo.zip",
      mimeType: "application/zip",
    });
    expect("respuesta" in noSoportado && noSoportado.respuesta.status).toBe(415);

    mocks.descargarDocumento.mockRejectedValueOnce(new Error("fallo de red"));
    const fallo = await vistaDocumentoExpediente({
      storagePath: "p1/notas.txt",
      nombre: "notas.txt",
      mimeType: "text/plain",
    });
    expect("respuesta" in fallo && fallo.respuesta.status).toBe(500);
  });
});

describe("textoParaVisor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reutiliza el texto guardado si coincide con VERSION_EXTRACCION", async () => {
    const res = await textoParaVisor({
      versionId: "d1",
      nombre: "acta.pdf",
      mimeType: "application/pdf",
      storagePath: "p1/acta.pdf",
      texto: { version: VERSION_EXTRACCION, estado: "texto", paginas: 4, texto: "Contenido guardado" },
    });

    expect(res).toEqual({ estado: "texto", paginas: 4, texto: "Contenido guardado" });
    expect(mocks.descargarDocumento).not.toHaveBeenCalled();
  });

  it("extrae y guarda el texto si todavía no existe o tiene una versión vieja", async () => {
    mocks.descargarDocumento.mockResolvedValueOnce(new Uint8Array([1, 2, 3]));
    const res = await textoParaVisor({
      versionId: "d2",
      nombre: "acta.pdf",
      mimeType: "application/pdf",
      storagePath: "p1/acta.pdf",
      texto: null,
    });

    expect(mocks.descargarDocumento).toHaveBeenCalledWith("p1/acta.pdf");
    expect(mocks.extraerYGuardar).toHaveBeenCalledTimes(1);
    expect(res).toEqual({ estado: "texto", paginas: 2, texto: "Texto extraído" });
  });
});
