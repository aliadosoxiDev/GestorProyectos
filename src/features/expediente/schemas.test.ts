import { describe, expect, it } from "vitest";
import { MAX_TAMANO_DOCUMENTO, tipoDeArchivo } from "./domain/archivos-admitidos";
import { archivoSchema, registrarDocumentoSchema } from "./schemas";

const UUID = "3f6c2a1e-8b4d-4c2a-9e1f-1a2b3c4d5e6f";

describe("archivoSchema", () => {
  const base = { proyectoId: UUID, nombre: "rut.pdf", mimeType: "application/pdf", tamanoBytes: 1000 };

  it("acepta un PDF dentro del límite", () => {
    expect(archivoSchema.safeParse(base).success).toBe(true);
  });

  it("rechaza tipos no permitidos", () => {
    const r = archivoSchema.safeParse({ ...base, mimeType: "application/zip" });
    expect(r.success).toBe(false);
  });

  it.each(["xlsx", "xlsm", "xlsb", "xls", "xltx", "ods"])("acepta hojas de cálculo .%s aunque el navegador no dé el tipo", (ext) => {
    const nombre = `presupuesto.${ext}`;
    for (const tipo of ["", "application/octet-stream"]) {
      expect(archivoSchema.safeParse({ ...base, nombre, mimeType: tipoDeArchivo(nombre, tipo) }).success).toBe(true);
    }
  });

  it("conserva el tipo que da el navegador si es admitido", () => {
    expect(tipoDeArchivo("Presupuesto.XLSM", "application/vnd.ms-excel.sheet.macroEnabled.12")).toBe(
      "application/vnd.ms-excel.sheet.macroEnabled.12",
    );
    expect(tipoDeArchivo("comprimido.zip", "application/zip")).toBe("application/zip");
  });

  it("rechaza archivos de más de 50 MB", () => {
    const r = archivoSchema.safeParse({ ...base, tamanoBytes: MAX_TAMANO_DOCUMENTO + 1 });
    expect(r.success).toBe(false);
  });

  it("registrarDocumento exige storagePath", () => {
    expect(registrarDocumentoSchema.safeParse(base).success).toBe(false);
    expect(registrarDocumentoSchema.safeParse({ ...base, storagePath: `${UUID}/x-rut.pdf` }).success).toBe(true);
  });
});
