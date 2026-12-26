import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArchivoCopiado, ArchivoEnDrive } from "../domain/drive";

const listarArchivosCarpeta = vi.hoisted(() => vi.fn());
const obtenerCarpetaDrive = vi.hoisted(() => vi.fn());
const listarArchivosDrive = vi.hoisted(() => vi.fn());

class ErrorDrive extends Error {
  constructor(mensaje: string, readonly sinAcceso: boolean) {
    super(mensaje);
  }
}

vi.mock("./google-drive", () => ({ listarArchivosCarpeta, descargarArchivoDrive: vi.fn(), ErrorDrive }));
vi.mock("../data/obtener-carpeta-drive", () => ({ obtenerCarpetaDrive }));
vi.mock("../data/listar-archivos-drive", () => ({ listarArchivosDrive }));
vi.mock("../data/registrar-archivo-drive", () => ({ registrarArchivoDrive: vi.fn() }));
vi.mock("@/lib/storage", () => ({ eliminarArchivos: vi.fn(), rutaDocumento: vi.fn(), subirArchivo: vi.fn() }));
vi.mock("@/lib/documentos/extraer-texto", () => ({ huellaArchivo: vi.fn() }));

const { hayCambiosSinCopiar } = await import("./sincronizar-drive");

const enDrive: ArchivoEnDrive = { id: "a", ruta: "a.pdf", mimeType: "application/pdf", version: "1", md5: "m1", tamano: 10 };
const copiado: ArchivoCopiado = { archivoId: "a", ruta: "a.pdf", versionDrive: "1", md5: "m1", estado: "activo", documentoId: "d", vigente: true };
const carpeta = { carpetaId: "c", estado: "activa", omitidos: [] as unknown[] };

beforeEach(() => {
  vi.clearAllMocks();
  obtenerCarpetaDrive.mockResolvedValue(carpeta);
  listarArchivosDrive.mockResolvedValue([copiado]);
  listarArchivosCarpeta.mockResolvedValue([enDrive]);
});

describe("hayCambiosSinCopiar", () => {
  it("no consulta Drive sin carpeta o con la carpeta en pausa", async () => {
    obtenerCarpetaDrive.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...carpeta, estado: "pausada" });
    expect(await hayCambiosSinCopiar("p")).toBe(false);
    expect(await hayCambiosSinCopiar("p")).toBe(false);
    expect(listarArchivosCarpeta).not.toHaveBeenCalled();
  });

  it("es falso si todo está copiado, aunque cambie solo la versión de Drive", async () => {
    expect(await hayCambiosSinCopiar("p")).toBe(false);
    listarArchivosCarpeta.mockResolvedValue([{ ...enDrive, version: "2" }]);
    expect(await hayCambiosSinCopiar("p")).toBe(false);
  });

  it.each([
    ["nuevo", [enDrive, { ...enDrive, id: "b", ruta: "b.pdf", md5: "m2" }]],
    ["con otro contenido", [{ ...enDrive, version: "2", md5: "m2" }]],
    ["con otro nombre", [{ ...enDrive, version: "2", ruta: "b.pdf" }]],
  ])("ve un archivo %s", async (_, archivos) => {
    listarArchivosCarpeta.mockResolvedValue(archivos);
    expect(await hayCambiosSinCopiar("p")).toBe(true);
  });

  it("no cuenta una descarga que falló hace poco", async () => {
    listarArchivosCarpeta.mockResolvedValue([{ ...enDrive, version: "2", md5: "m2" }]);
    const reintentarDesde = new Date(Date.now() + 60_000).toISOString();
    obtenerCarpetaDrive.mockResolvedValue({ ...carpeta, omitidos: [{ ruta: "a.pdf", motivo: "x", fallo: { archivoId: "a", version: "2", reintentarDesde } }] });
    expect(await hayCambiosSinCopiar("p")).toBe(false);
  });

  it("sin acceso vale lo copiado, y si Drive falla no afirma que esté al día", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    listarArchivosCarpeta.mockRejectedValueOnce(new ErrorDrive("404", true)).mockRejectedValueOnce(new Error("red"));
    expect(await hayCambiosSinCopiar("p")).toBe(false);
    expect(await hayCambiosSinCopiar("p")).toBe(true);
  });

  it("no espera a Drive más de diez segundos", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    listarArchivosCarpeta.mockReturnValue(new Promise(() => {}));
    const respuesta = hayCambiosSinCopiar("p");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await respuesta).toBe(true);
    vi.useRealTimers();
  });
});
