import { beforeEach, describe, expect, it, vi } from "vitest";

const descargarDocumento = vi.fn<(ruta: string) => Promise<Uint8Array>>();
vi.mock("@/lib/storage", () => ({ descargarDocumento }));

const MB = 1024 * 1024;
/** Simula un archivo de cierto tamaño sin reservar la memoria. */
const archivo = (bytes: number) => ({ byteLength: bytes }) as Uint8Array;

/** La caché vive en el módulo: cada prueba importa una copia nueva. */
async function cargar() {
  vi.resetModules();
  return (await import("./descargas")).descargarConCache;
}

beforeEach(() => {
  descargarDocumento.mockReset();
  descargarDocumento.mockImplementation(async () => archivo(MB));
});

describe("descargarConCache", () => {
  it("descarga una sola vez la misma ruta", async () => {
    const descargar = await cargar();
    const primero = await descargar("a.pdf");
    const segundo = await descargar("a.pdf");

    expect(segundo).toBe(primero);
    expect(descargarDocumento).toHaveBeenCalledTimes(1);
  });

  it("comparte la descarga en curso entre pedidos simultáneos", async () => {
    const descargar = await cargar();
    const [a, b] = await Promise.all([descargar("a.pdf"), descargar("a.pdf")]);

    expect(a).toBe(b);
    expect(descargarDocumento).toHaveBeenCalledTimes(1);
  });

  it("no guarda una descarga fallida y la reintenta", async () => {
    const descargar = await cargar();
    descargarDocumento.mockRejectedValueOnce(new Error("Storage caído"));

    await expect(descargar("a.pdf")).rejects.toThrow("Storage caído");
    await descargar("a.pdf");
    expect(descargarDocumento).toHaveBeenCalledTimes(2);
  });

  it("al pasar el límite saca lo usado hace más tiempo", async () => {
    const descargar = await cargar();
    descargarDocumento.mockImplementation(async () => archivo(60 * MB));

    await descargar("a.pdf");
    await descargar("b.pdf");
    await descargar("a.pdf"); // a queda como el más reciente
    await descargar("c.pdf"); // 180 MB: sale b
    expect(descargarDocumento).toHaveBeenCalledTimes(3);

    await descargar("a.pdf");
    await descargar("c.pdf");
    expect(descargarDocumento).toHaveBeenCalledTimes(3);

    await descargar("b.pdf");
    expect(descargarDocumento).toHaveBeenCalledTimes(4);
  });

  it("no guarda un archivo más grande que el límite", async () => {
    const descargar = await cargar();
    descargarDocumento.mockImplementation(async () => archivo(200 * MB));

    await descargar("enorme.pdf");
    await descargar("enorme.pdf");
    expect(descargarDocumento).toHaveBeenCalledTimes(2);
  });
});
