import "server-only";
import { beforeEach, expect, it, vi } from "vitest";
import { listarArchivosDrive } from "@/features/expediente/data/listar-archivos-drive";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { ErrorDrive, listarArchivosCarpeta } from "./google-drive";
import { revisarCarpetaDrive } from "./herramienta-drive";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/inngest/client", () => ({ inngest: { send } }));
vi.mock("@/features/expediente/data/listar-archivos-drive", () => ({ listarArchivosDrive: vi.fn(async () => []) }));
vi.mock("@/features/expediente/data/obtener-carpeta-drive", () => ({ obtenerCarpetaDrive: vi.fn() }));
vi.mock("./google-drive", async (original) => ({
  ...(await original<typeof import("./google-drive")>()),
  correoCuentaServicio: () => null,
  listarArchivosCarpeta: vi.fn(),
}));

const PROYECTO = "11111111-1111-4111-8111-111111111111";
type Carpeta = NonNullable<Awaited<ReturnType<typeof obtenerCarpetaDrive>>>;
const carpeta = (cambios: Partial<Carpeta> = {}): Carpeta => ({
  id: "c", proyectoId: PROYECTO, carpetaId: "carpeta-123", nombre: "Expediente", estado: "activa",
  ultimaSincronizacion: new Date("2026-12-22T20:00:00Z"), ultimoError: null, omitidos: [], vinculadaPor: null,
  createdAt: new Date(), updatedAt: new Date(), documentos: 3, ...cambios,
});
const archivo = { id: "a", ruta: "Acta.pdf", mimeType: "application/pdf", version: "1", md5: "m", tamano: 10 };

beforeEach(() => {
  send.mockReset();
  vi.mocked(obtenerCarpetaDrive).mockResolvedValue(carpeta());
  vi.mocked(listarArchivosCarpeta).mockResolvedValue([archivo]);
  vi.mocked(listarArchivosDrive).mockResolvedValue([]);
});

it("adelanta la copia si hay archivos nuevos", async () => {
  const r = await revisarCarpetaDrive(PROYECTO, "acta");
  expect(send).toHaveBeenCalledTimes(1);
  expect(r).toMatchObject({ nuevos: { cuantos: 1, archivos: ["Acta.pdf"] }, copia: expect.stringContaining("copiando ahora") });
});

it("no pide nada si está al día o pausada", async () => {
  vi.mocked(listarArchivosCarpeta).mockResolvedValueOnce([]);
  expect(await revisarCarpetaDrive(PROYECTO, null)).toMatchObject({ copia: expect.stringContaining("al día") });
  vi.mocked(obtenerCarpetaDrive).mockResolvedValue(carpeta({ estado: "pausada" }));
  expect(await revisarCarpetaDrive(PROYECTO, null)).toMatchObject({ copia: expect.stringContaining("pausada") });
  expect(send).not.toHaveBeenCalled();
});

it("dice que no hay carpeta sin consultar Drive", async () => {
  vi.mocked(obtenerCarpetaDrive).mockResolvedValue(null);
  vi.mocked(listarArchivosCarpeta).mockClear();
  expect(await revisarCarpetaDrive(PROYECTO, "acta")).toMatchObject({ vinculada: false });
  expect(listarArchivosCarpeta).not.toHaveBeenCalled();
});

it("si Drive falla, conserva lo guardado y no afirma que el archivo falte", async () => {
  vi.mocked(listarArchivosCarpeta).mockRejectedValueOnce(new ErrorDrive("caído", 500));
  const r = await revisarCarpetaDrive(PROYECTO, "acta");
  expect(r).toMatchObject({ documentosCopiados: 3, error: expect.stringContaining("no afirmes") });
  expect(send).not.toHaveBeenCalled();
});
