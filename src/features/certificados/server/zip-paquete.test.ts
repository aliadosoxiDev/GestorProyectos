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
  const libro = { titulo: "Cotización", subtitulo: "", hojas: [{ nombre: "Cotización", titulo: "", columnas: [{ titulo: "Ítem", tipo: "texto" as const }], filas: [[{ texto: "Portátil" }]] }] };
  const paquete = {
    proyecto: { nombre: "Dotación", entidad: "Gobernación", municipios: ["Apía"] },
    departamental: true,
    archivos: [{ tipo: "afectacion", ambito: "", creado: new Date(), storagePath: "vigente", libro: null }, { tipo: "cotizacion", ambito: "Equipos", creado: new Date(), storagePath: "carta", libro }],
    anexo: { nombre: "Anexo.xlsx", storagePath: "excel" },
    bloqueos: ["Falta un alcalde.", "Faltan archivos del paquete."],
    impedimentos: ["Faltan archivos del paquete."],
  };
  expect(await urlZipPaquete("p", paquete)).toBeNull();
  expect(descargarDocumento).not.toHaveBeenCalled();
  expect(await urlZipPaquete("p", { ...paquete, bloqueos: ["Falta un alcalde."], impedimentos: [] })).toBe("url-firmada");
  const zip = await JSZip.loadAsync(vi.mocked(subirArchivo).mock.calls[0][1]);
  expect(await zip.file("1. Certificado de afectación (Gobernador).docx")!.async("text")).toBe("vigente");
  expect(await zip.file("2. Solicitud de cotización. Equipos.docx")!.async("text")).toBe("carta");
  const excel = await JSZip.loadAsync(await zip.file("2. Solicitud de cotización. Equipos.xlsx")!.async("uint8array"));
  expect(await excel.file("xl/worksheets/sheet1.xml")!.async("text")).toContain("Portátil");
  expect(await zip.file("Anexo.xlsx")!.async("text")).toBe("excel");
});
