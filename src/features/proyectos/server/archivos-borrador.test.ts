import "server-only";
import { expect, it, vi } from "vitest";
import { archivosDeCarpeta } from "./archivos-borrador";
import { listarArchivosCarpeta } from "@/features/expediente/server/google-drive";

vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("@/features/expediente/server/google-drive", () => ({ listarArchivosCarpeta: vi.fn(), descargarArchivoDrive: vi.fn() }));

const enDrive = (ruta: string, mimeType: string) => ({ id: ruta, ruta, mimeType, version: "1", md5: null, tamano: 10 });

it("reutiliza la lista de la carpeta entre turnos, omite lo no admitido y la renueva al leer", async () => {
  const listar = vi.mocked(listarArchivosCarpeta).mockResolvedValue([
    enDrive("UNGRD/Seguimiento", "application/vnd.google-apps.spreadsheet"),
    enDrive("Formulario", "application/vnd.google-apps.form"),
  ]);
  expect((await archivosDeCarpeta("carpeta-1")).map((a) => a.nombre)).toEqual(["UNGRD/Seguimiento.xlsx"]);
  await archivosDeCarpeta("carpeta-1");
  expect(listar).toHaveBeenCalledTimes(1);
  await archivosDeCarpeta("carpeta-1", { reciente: true });
  expect(listar).toHaveBeenCalledTimes(2);
});

it("no guarda un fallo", async () => {
  vi.mocked(listarArchivosCarpeta).mockRejectedValueOnce(new Error("403")).mockResolvedValueOnce([]);
  await expect(archivosDeCarpeta("carpeta-2")).rejects.toThrow("403");
  expect(await archivosDeCarpeta("carpeta-2")).toEqual([]);
});
