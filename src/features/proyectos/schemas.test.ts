import { describe, expect, it } from "vitest";
import { archivoSchema, crearProyectoSchema, MAX_TAMANO_DOCUMENTO, registrarDocumentoSchema } from "./schemas";

const UUID = "3f6c2a1e-8b4d-4c2a-9e1f-1a2b3c4d5e6f";

describe("crearProyectoSchema", () => {
  it("recorta espacios y convierte opcionales vacíos en null", () => {
    const datos = crearProyectoSchema.parse({
      nombre: "  Puente vereda El Retiro ",
      entidad: "Gobernación de Risaralda",
      departamento: "",
      municipio: "Pereira",
    });
    expect(datos).toEqual({
      nombre: "Puente vereda El Retiro",
      entidad: "Gobernación de Risaralda",
      departamento: null,
      municipio: "Pereira",
      descripcion: null,
    });
  });

  it("exige nombre y entidad de al menos 3 caracteres", () => {
    const r = crearProyectoSchema.safeParse({ nombre: "ab", entidad: "  " });
    expect(r.success).toBe(false);
  });
});

describe("archivoSchema", () => {
  const base = { proyectoId: UUID, nombre: "rut.pdf", mimeType: "application/pdf", tamanoBytes: 1000 };

  it("acepta un PDF dentro del límite", () => {
    expect(archivoSchema.safeParse(base).success).toBe(true);
  });

  it("rechaza tipos no permitidos", () => {
    const r = archivoSchema.safeParse({ ...base, mimeType: "application/zip" });
    expect(r.success).toBe(false);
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
