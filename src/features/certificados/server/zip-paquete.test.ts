import JSZip from "jszip";
import { expect, it, vi } from "vitest";
import { descargarDocumento, subirArchivo } from "@/lib/storage";
import { urlZipPaquete } from "./zip-paquete";

vi.mock("@/lib/storage", () => ({
  descargarDocumento: vi.fn(async (ruta: string) => Buffer.from(ruta)),
  subirArchivo: vi.fn(),
  crearUrlDeDescarga: vi.fn(async () => "url-firmada"),
}));

it("empaqueta aunque el control tenga avisos, pero no si falta un archivo", async () => {
  const paquete = {
    proyecto: { entidad: "Gobernación", municipios: ["Apía"] },
    departamental: true,
    archivos: [{ tipo: "afectacion", ambito: "", creado: new Date(), storagePath: "vigente" }],
    anexo: { nombre: "Anexo.xlsx", storagePath: "excel" },
    bloqueos: ["Falta un alcalde.", "Faltan archivos del paquete."],
    impedimentos: ["Faltan archivos del paquete."],
  };
  expect(await urlZipPaquete("p", paquete)).toBeNull();
  expect(descargarDocumento).not.toHaveBeenCalled();
  expect(await urlZipPaquete("p", { ...paquete, bloqueos: ["Falta un alcalde."], impedimentos: [] })).toBe("url-firmada");
  const zip = await JSZip.loadAsync(vi.mocked(subirArchivo).mock.calls[0][1]);
  expect(await zip.file("1. Certificado de afectación (Gobernador).docx")!.async("text")).toBe("vigente");
  expect(await zip.file("Anexo.xlsx")!.async("text")).toBe("excel");
});
