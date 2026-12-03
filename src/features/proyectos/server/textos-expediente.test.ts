import { describe, expect, it, vi } from "vitest";
import { VERSION_EXTRACCION } from "@/lib/ai/extraer-texto";
import { entradasExpediente, MAX_EXTRACCIONES_SIMULTANEAS, type DocumentoConTexto } from "./textos-expediente";

vi.mock("../data/guardar-texto-documento", () => ({ guardarTextoDocumento: vi.fn(async () => {}) }));

const doc = (i: number): DocumentoConTexto => ({
  id: `doc-${i}`,
  nombre: `nota-${i}.txt`,
  mimeType: "text/plain",
  storagePath: `p/${i}`,
  tamanoBytes: 5,
  texto: null,
});

describe("entradasExpediente", () => {
  it("no extrae más de MAX_EXTRACCIONES_SIMULTANEAS documentos a la vez y conserva el orden", async () => {
    let activos = 0;
    let maximo = 0;
    const descargar = async (ruta: string) => {
      activos++;
      maximo = Math.max(maximo, activos);
      await new Promise((r) => setTimeout(r, 5));
      activos--;
      return new TextEncoder().encode(`texto ${ruta}`);
    };

    const entradas = await entradasExpediente(Array.from({ length: 10 }, (_, i) => doc(i)), descargar);

    expect(maximo).toBe(MAX_EXTRACCIONES_SIMULTANEAS);
    expect(entradas.map((e) => e.extraido.texto)).toEqual(Array.from({ length: 10 }, (_, i) => `texto p/${i}`));
  });

  it("no descarga los documentos que ya tienen texto guardado", async () => {
    const descargar = vi.fn(async () => new Uint8Array());
    const conTexto = { ...doc(0), texto: { version: VERSION_EXTRACCION, estado: "texto" as const, paginas: 0, texto: "guardado" } };

    const [entrada] = await entradasExpediente([conTexto], descargar);

    expect(entrada.extraido.texto).toBe("guardado");
    expect(descargar).not.toHaveBeenCalled();
  });
});
