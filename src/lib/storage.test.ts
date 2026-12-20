import { afterEach, expect, it, vi } from "vitest";
import { crearUrlDeDescarga, crearUrlDeVista, subirArchivo } from "./storage";

const firmar = vi.hoisted(() => vi.fn());
vi.mock("@/env", () => ({ env: { SUPABASE_STORAGE_BUCKET: "prueba" } }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ storage: { from: () => ({ createSignedUrl: firmar, upload: async () => ({ error: null }) }) } }),
}));
afterEach(() => { vi.useRealTimers(); });

it("reutiliza la firma de vista por ruta y la renueva antes de vencer o si se reemplaza el archivo", async () => {
  vi.useFakeTimers();
  firmar.mockImplementation(async () => ({ data: { signedUrl: String(firmar.mock.calls.length) } }));
  expect(await crearUrlDeVista("a")).toBe("1");
  expect(await crearUrlDeVista("b")).toBe("2");
  vi.advanceTimersByTime(20 * 60_000);
  expect(await crearUrlDeVista("a")).toBe("1");
  expect(await crearUrlDeDescarga("a", "a.pdf")).toBe("3");
  expect(firmar).toHaveBeenLastCalledWith("a", 60, { download: "a.pdf" });
  vi.advanceTimersByTime(5 * 60_000);
  expect(await crearUrlDeVista("a")).toBe("4");
  await subirArchivo("a", new Uint8Array(), "application/pdf");
  expect(await crearUrlDeVista("a")).toBe("5");
});
