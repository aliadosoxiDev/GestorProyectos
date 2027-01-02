import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AdjuntoDelHilo } from "../domain/adjuntos";

const { listar, guardar, extraer, descargar } = vi.hoisted(() => ({ listar: vi.fn(), guardar: vi.fn(), extraer: vi.fn(), descargar: vi.fn() }));
vi.mock("../data/listar-adjuntos-hilo", () => ({ listarAdjuntosHilo: listar }));
vi.mock("../data/guardar-texto-adjunto", () => ({ guardarTextoAdjunto: guardar }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: descargar }));
vi.mock("@/lib/documentos/extraer-texto", () => ({ VERSION_EXTRACCION: 3, esImagen: (m: string) => m.startsWith("image/"), extraerTexto: extraer }));
vi.mock("@/features/expediente/server/leer-documento-expediente", async () => {
  const { normalizarNombre } = await import("@/features/expediente/domain/organizar-expediente");
  return {
    documentoPorNombre: (ds: { nombre: string }[], n: string) => {
      const doc = ds.find((d) => normalizarNombre(d.nombre) === normalizarNombre(n));
      return doc ? { doc } : { candidatos: [] };
    },
  };
});

import { adjuntosDelTurno, leerAdjuntosNuevos } from "./adjuntos-del-turno";

const adjunto = (extra: Partial<AdjuntoDelHilo>): AdjuntoDelHilo => ({
  id: crypto.randomUUID(), mensajeId: "m1", nombre: "nota.pdf", enExpediente: null, storagePath: "p/chat/x", mimeType: "application/pdf",
  tamanoBytes: 10, sha256: null, igualAlExpediente: false, createdAt: new Date(), estado: "texto", paginas: 2, texto: "Son 37 sedes.", ...extra,
});
const turno = (extra = {}) => adjuntosDelTurno({ hiloId: "h", mensajeId: "m1", ve: true, expediente: [], ...extra });

beforeEach(() => {
  vi.clearAllMocks();
  descargar.mockResolvedValue(new Uint8Array([1]));
  extraer.mockResolvedValue({ estado: "texto", paginas: 0, texto: "Leído ahora" });
});

describe("adjuntosDelTurno", () => {
  it("sin archivos no agrega nada al turno", async () => {
    listar.mockResolvedValue([]);
    expect(await turno()).toEqual({ mensaje: null, texto: "", herramientas: {}, documentos: [], leidosDelExpediente: new Set() });
  });

  it("da el texto de lo recién adjuntado y solo el nombre de lo anterior", async () => {
    listar.mockResolvedValue([adjunto({ mensajeId: "m0", nombre: "viejo.pdf", texto: "Dato viejo" }), adjunto({})]);
    const { texto, herramientas } = await turno();
    expect(texto).toContain("Son 37 sedes.");
    expect(texto).toContain("«viejo.pdf»");
    expect(texto).not.toContain("Dato viejo");
    expect(herramientas).toHaveProperty("leerArchivoDelChat");
    // A qué archivo se refiere el mensaje lo dice el código: a un «resúmeme esto» Hugo contestó sobre el proyecto.
    expect(texto).toContain("vino con «nota.pdf».");
  });

  it("dice que falta texto cuando el archivo es largo, y nunca lo corta en silencio", async () => {
    listar.mockResolvedValue([adjunto({ texto: "línea de prueba\n".repeat(2_000) })]);
    expect((await turno()).texto).toMatch(/Sigue con leerArchivoDelChat desde \d+/);
  });

  it("manda la imagen al modelo que ve, sin gastar OCR", async () => {
    listar.mockResolvedValue([adjunto({ nombre: "captura.png", mimeType: "image/png", estado: null, texto: null })]);
    const { mensaje } = await turno();
    expect(mensaje?.content).toContainEqual(expect.objectContaining({ type: "file", mediaType: "image/png" }));
    expect(extraer).not.toHaveBeenCalled();
  });

  it("al modelo que no ve le da lo que transcribió el OCR y lo guarda", async () => {
    listar.mockResolvedValue([adjunto({ nombre: "captura.png", mimeType: "image/png", estado: null, texto: null })]);
    const { mensaje, texto } = await turno({ ve: false });
    expect(texto).toContain("Leído ahora");
    expect(guardar).toHaveBeenCalledOnce();
    expect(mensaje?.content).not.toContainEqual(expect.objectContaining({ type: "file" }));
  });

  it("avisa lo que no pudo leer, para que Hugo no lo suponga", async () => {
    listar.mockResolvedValue([adjunto({ estado: "danado", texto: null })]);
    expect((await turno()).texto).toContain("No se le pudo leer texto");
  });

  it("no confunde un archivo del chat con el del expediente que se llama igual", async () => {
    listar.mockResolvedValue([adjunto({ nombre: "Sedes.xlsx" })]);
    const { documentos, texto } = await turno({ expediente: ["Sedes.xlsx"] });
    expect(documentos[0].nombre).toBe("Sedes (del chat).xlsx");
    expect(texto).toContain("«Sedes (del chat).xlsx»");
  });
});

describe("un archivo que también está en el expediente", () => {
  it("si es idéntico, se cita con el nombre de allá", async () => {
    listar.mockResolvedValue([adjunto({ enExpediente: "Predios/Nota.pdf", igualAlExpediente: true })]);
    const { texto, leidosDelExpediente } = await turno();
    expect(texto).toContain("Es idéntico a «Predios/Nota.pdf»");
    // Sin esto, la respuesta salía con «Cité sin abrirlos» por un contenido que sí leyó.
    expect([...leidosDelExpediente]).toEqual(["Predios/Nota.pdf"]);
  });

  it("si es de un mensaje anterior, cuenta como leído solo cuando Hugo lo abre", async () => {
    listar.mockResolvedValue([adjunto({ mensajeId: "m0", enExpediente: "Predios/Nota.pdf", igualAlExpediente: true })]);
    const { herramientas, leidosDelExpediente } = await turno();
    expect(leidosDelExpediente.size).toBe(0);
    await herramientas.leerArchivoDelChat.execute!({ archivo: "nota.pdf" }, {} as never);
    expect(leidosDelExpediente.size).toBe(1);
  });

  it("si el contenido puede ser otro, no deja citar el del chat como si fuera el soporte", async () => {
    listar.mockResolvedValue([adjunto({ enExpediente: "Predios/Nota.pdf" })]);
    const { texto, leidosDelExpediente } = await turno();
    expect(texto).toContain("puede tener otro contenido");
    expect(leidosDelExpediente.size).toBe(0);
    expect(texto).not.toContain("Es idéntico");
  });
});

describe("leerAdjuntosNuevos", () => {
  it("lee lo que falta y deja las imágenes para el modelo", async () => {
    listar.mockResolvedValue([adjunto({}), adjunto({ estado: null }), adjunto({ estado: null, mimeType: "image/png" })]);
    expect(await leerAdjuntosNuevos("h")).toBe(1);
    expect(extraer).toHaveBeenCalledOnce();
  });
});
