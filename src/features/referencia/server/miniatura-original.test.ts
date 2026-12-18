import { beforeEach, expect, it, vi } from "vitest";
import type { DocumentoReferencia } from "./referencia";

const { bucket, descargas } = vi.hoisted(() => ({ bucket: new Map<string, Uint8Array>(), descargas: [] as string[] }));
vi.mock("@/env", () => ({ env: { SUPABASE_STORAGE_BUCKET: "documentos" } }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/storage", async (original) => ({
  ...(await original<typeof import("@/lib/storage")>()),
  descargarDocumento: vi.fn(async (ruta: string) => {
    descargas.push(ruta);
    const bytes = bucket.get(ruta);
    if (!bytes) throw new Error("Object not found");
    return bytes;
  }),
  subirArchivo: vi.fn(async (ruta: string, bytes: Uint8Array) => {
    bucket.set(ruta, bytes);
  }),
}));
vi.mock("./indice", () => ({ leerTexto: async () => "Texto extraído del documento" }));

const { miniaturaOriginal } = await import("./miniatura-original");
const { rutaMiniatura } = await import("@/lib/storage");

function documento(archivo: string, mimeType: string, storagePath: string, titulo = "Lista de precios") {
  return { id: "doc", titulo, descripcion: "", archivo, ruta: "app/doc", subido: { storagePath, mimeType } } as unknown as DocumentoReferencia;
}

beforeEach(() => {
  bucket.clear();
  descargas.length = 0;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

it("dibuja la miniatura del original una vez y después la sirve sin descargarlo", async () => {
  const ruta = "referencia/app/uuid-precios.csv";
  bucket.set(ruta, new TextEncoder().encode("Ítem,Valor\nSilla,500"));
  const primera = await (await miniaturaOriginal(documento("precios.csv", "text/csv", ruta))).text();
  expect(primera).toContain("Silla");
  expect(bucket.has(rutaMiniatura(ruta))).toBe(true);

  descargas.length = 0;
  const segunda = await miniaturaOriginal(documento("precios.csv", "text/csv", ruta, "Precios 2027"));
  const html = await segunda.text();
  expect(descargas).toEqual([rutaMiniatura(ruta)]);
  expect(html).toContain("Silla");
  // El título va al servir, no queda congelado en la guardada.
  expect(html).toContain("<title>Precios 2027</title>");
  expect(segunda.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
});

it("no guarda el respaldo con texto si el original falla", async () => {
  const ruta = "referencia/app/uuid-falta.csv";
  const html = await (await miniaturaOriginal(documento("falta.csv", "text/csv", ruta))).text();
  expect(html).toContain("Texto extraído del documento");
  expect(bucket.has(rutaMiniatura(ruta))).toBe(false);
});

it("no descarga el original de un formato sin dibujo propio", async () => {
  const ruta = "referencia/app/uuid-plano.dwg";
  bucket.set(ruta, new Uint8Array(10));
  await miniaturaOriginal(documento("plano.dwg", "application/acad", ruta));
  expect(descargas).not.toContain(ruta);
  expect(bucket.has(rutaMiniatura(ruta))).toBe(false);
});
