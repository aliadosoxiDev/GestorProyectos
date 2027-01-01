import { beforeEach, expect, it, vi } from "vitest";
import { listarArchivosDrive } from "@/features/expediente/data/listar-archivos-drive";
import { obtenerCarpetaDrive } from "@/features/expediente/data/obtener-carpeta-drive";
import { ErrorDrive, listarArchivosCarpeta } from "@/features/expediente/server/google-drive";
import { revisarDriveMcp } from "./revisar-drive-mcp";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/inngest/client", () => ({ inngest: { send } }));
vi.mock("@/features/expediente/data/listar-archivos-drive", () => ({ listarArchivosDrive: vi.fn(async () => []) }));
vi.mock("@/features/expediente/data/obtener-carpeta-drive", () => ({ obtenerCarpetaDrive: vi.fn() }));
vi.mock("@/features/expediente/server/google-drive", async (original) => ({
  ...(await original<typeof import("@/features/expediente/server/google-drive")>()),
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
const acta = { id: "a", ruta: "Acta.pdf", mimeType: "application/pdf", version: "1", md5: "m1", tamano: 10 };
const oferta = { id: "b", ruta: "Oferta.pdf", mimeType: "application/pdf", version: "1", md5: "m2", tamano: 20 };

beforeEach(() => {
  send.mockReset().mockResolvedValue({});
  vi.mocked(obtenerCarpetaDrive).mockResolvedValue(carpeta());
  vi.mocked(listarArchivosCarpeta).mockResolvedValue([acta]);
  vi.mocked(listarArchivosDrive).mockResolvedValue([]);
});

it("mantiene el mismo id dentro de 5 minutos, pero cambia si actualiza carpeta.updatedAt, pasan 5 minutos o aparece otro archivo", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2027-01-01T12:00:10.000Z"));
    const r1 = await revisarDriveMcp(PROYECTO, "acta");
    expect(r1).toMatchObject({ copia: expect.stringContaining("Se pidió la sincronización") });
    vi.setSystemTime(new Date("2027-01-01T12:04:50.000Z"));
    await revisarDriveMcp(PROYECTO, "acta");

    const id1 = send.mock.calls[0][0].id as string;
    const id2 = send.mock.calls[1][0].id as string;
    expect(id1).toBe(id2);

    // Si la corrida anterior falló o terminó, carpeta.updatedAt cambia y permite pedir otra enseguida.
    vi.mocked(obtenerCarpetaDrive).mockResolvedValue(carpeta({ updatedAt: new Date("2027-01-01T12:04:55.000Z") }));
    await revisarDriveMcp(PROYECTO, "acta");
    const idTrasFallo = send.mock.calls[2][0].id as string;
    expect(idTrasFallo).not.toBe(id1);

    // Si pasan más de 5 minutos sin cambiar updatedAt (p. ej. detenida), también genera un id nuevo.
    vi.setSystemTime(new Date("2027-01-01T12:10:00.000Z"));
    await revisarDriveMcp(PROYECTO, "acta");
    const idTrasVentana = send.mock.calls[3][0].id as string;
    expect(idTrasVentana).not.toBe(idTrasFallo);

    // Aparece un archivo nuevo: debe cambiar el id para no suprimir la novedad.
    vi.mocked(listarArchivosCarpeta).mockResolvedValue([acta, oferta]);
    await revisarDriveMcp(PROYECTO, "oferta");
    const idNuevoArchivo = send.mock.calls[4][0].id as string;
    expect(idNuevoArchivo).not.toBe(idTrasVentana);
  } finally {
    vi.useRealTimers();
  }
});

it("si Drive falla devuelve reintentable=true y no pide sincronización", async () => {
  vi.mocked(listarArchivosCarpeta).mockRejectedValueOnce(new ErrorDrive("caído", 500));
  const r = await revisarDriveMcp(PROYECTO, "acta");
  expect(r).toMatchObject({ reintentable: true, error: expect.stringContaining("no afirmes") });
  expect(send).not.toHaveBeenCalled();
});
