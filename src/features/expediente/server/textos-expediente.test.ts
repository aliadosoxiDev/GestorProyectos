import { describe, expect, it, vi } from "vitest";
import { huellaArchivo, VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import { entradasExpediente, MAX_EXTRACCIONES_SIMULTANEAS, type DocumentoConTexto } from "./textos-expediente";

vi.mock("@/features/expediente/data/guardar-texto-documento", () => ({ guardarTextoDocumento: vi.fn(async () => {}) }));
vi.mock("@/features/expediente/server/indexar-texto", () => ({ indexarTexto: vi.fn(async () => 1) }));
vi.mock("@/features/referencia/server/indice", () => ({
  referenciasPorHuella: async () => new Map([["h-manual", { titulo: "Manual Operativo OXI", version: "2026" }]]),
}));
vi.mock("@/features/expediente/data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn(async () => []) }));

const doc = (i: number, sha256: string | null = null, referencia: string | null = null): DocumentoConTexto => ({
  id: `doc-${i}`,
  nombre: `nota-${i}.txt`,
  origen: "manual",
  createdAt: new Date(0),
  versionId: `version-${i}`,
  numero: 1,
  versionCreadaEn: new Date(0),
  mimeType: "text/plain",
  storagePath: `p/${i}`,
  tamanoBytes: 5,
  sha256,
  referencia,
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

  it("marca el documento de la biblioteca con la referencia que trajo la consulta", async () => {
    const texto = { version: VERSION_EXTRACCION, estado: "texto" as const, paginas: 0, texto: "manual" };
    const [propio, deReferencia] = await entradasExpediente(
      [
        { ...doc(0, "otra"), texto },
        { ...doc(1, "h-manual", "Manual Operativo OXI, versión 2026"), texto },
      ],
      async () => new Uint8Array(),
    );

    expect(propio.referencia).toBeNull();
    expect(deReferencia.referencia).toBe("Manual Operativo OXI, versión 2026");
  });

  it("calcula la huella al extraer y reconoce el archivo", async () => {
    const contenido = new TextEncoder().encode("contenido del documento");
    const [entrada] = await entradasExpediente([doc(0)], async () => contenido);

    expect(entrada.referencia).toBeNull();
    expect(huellaArchivo(contenido)).toMatch(/^[0-9a-f]{64}$/);
  });
});
