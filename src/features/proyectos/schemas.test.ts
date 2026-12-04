import { describe, expect, it } from "vitest";
import { archivoSchema, crearProyectoSchema, MAX_TAMANO_DOCUMENTO, registrarDocumentoSchema } from "./schemas";

const UUID = "3f6c2a1e-8b4d-4c2a-9e1f-1a2b3c4d5e6f";

const BASE = {
  nombre: "Puente vereda El Retiro",
  entidad: "Gobernación de Risaralda",
  modalidad: "oxi_reconstruccion" as const,
  opcion: "fiducia" as const,
  fase: "factibilidad" as const,
  lineaInversion: "transporte" as const,
  tipoIntervencion: "obra" as const,
};

describe("crearProyectoSchema", () => {
  it("recorta espacios y convierte opcionales vacíos en null", () => {
    const datos = crearProyectoSchema.parse({
      nombre: "  Puente vereda El Retiro ",
      entidad: "Gobernación de Risaralda",
      departamento: "Risaralda",
      municipio: "Pereira",
      descripcion: "  ",
      modalidad: "oxi_tradicional",
      opcion: "convenio",
      fase: "prefactibilidad",
      lineaInversion: "transporte",
      tipoIntervencion: "dotacion",
      bpin: " 2025000040013 ",
    });
    expect(datos).toEqual({
      nombre: "Puente vereda El Retiro",
      entidad: "Gobernación de Risaralda",
      departamento: "Risaralda",
      municipio: "Pereira",
      descripcion: null,
      modalidad: "oxi_tradicional",
      opcion: "convenio",
      fase: "prefactibilidad",
      lineaInversion: "transporte",
      tipoIntervencion: "dotacion",
      bpin: "2025000040013",
    });
  });

  it("exige una modalidad conocida", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, modalidad: undefined }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, modalidad: "regalias" }).success).toBe(false);
  });

  it("solo admite las líneas de la modalidad", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, lineaInversion: "cultura" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, modalidad: "oxi_tradicional", opcion: "convenio", lineaInversion: "cultura" }).success).toBe(true);
    expect(crearProyectoSchema.safeParse({ ...BASE, lineaInversion: "deporte" }).success).toBe(true);
  });

  it("en la modalidad ordinaria con Fiducia solo admite los sectores de los Anexos 7 y 10", () => {
    const ordinaria = { ...BASE, modalidad: "oxi_tradicional" as const, opcion: "fiducia" as const };
    expect(crearProyectoSchema.safeParse({ ...ordinaria, lineaInversion: "cultura" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...ordinaria, lineaInversion: "tic" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...ordinaria, lineaInversion: "transporte" }).success).toBe(true);
    expect(crearProyectoSchema.safeParse({ ...ordinaria, lineaInversion: "educacion" }).success).toBe(true);
  });

  it("en reconstrucción la opción no cambia las líneas", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, opcion: "convenio", lineaInversion: "deporte" }).success).toBe(true);
    expect(crearProyectoSchema.safeParse({ ...BASE, opcion: "convenio", lineaInversion: "cultura" }).success).toBe(false);
  });

  it("exige opción de vinculación y fase conocidas", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, opcion: undefined }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, opcion: "regalias" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, fase: undefined }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, fase: "perfil" }).success).toBe(false);
  });

  it("exige una línea de inversión del Anexo 1", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, lineaInversion: undefined }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, lineaInversion: "vivienda" }).success).toBe(false);
  });

  it("exige un tipo de intervención conocido", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, tipoIntervencion: undefined }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, tipoIntervencion: "consultoria" }).success).toBe(false);
  });

  it("deja el BPIN opcional y solo con números", () => {
    expect(crearProyectoSchema.parse({ ...BASE, bpin: "" }).bpin).toBeNull();
    expect(crearProyectoSchema.parse(BASE).bpin).toBeNull();
    expect(crearProyectoSchema.safeParse({ ...BASE, bpin: "2025-0000-40013" }).success).toBe(false);
  });

  it("exige nombre y entidad de al menos 3 caracteres", () => {
    const r = crearProyectoSchema.safeParse({ nombre: "ab", entidad: "  " });
    expect(r.success).toBe(false);
  });

  it("acepta departamento y municipio del catálogo", () => {
    const r = crearProyectoSchema.safeParse({ ...BASE, departamento: "Risaralda", municipio: "Pereira" });
    expect(r.success).toBe(true);
  });

  it("rechaza un departamento fuera del catálogo", () => {
    const r = crearProyectoSchema.safeParse({ ...BASE, departamento: "Risaraldá" });
    expect(r.success).toBe(false);
  });

  it("rechaza un municipio de otro departamento o sin departamento", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, departamento: "Caldas", municipio: "Pereira" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, municipio: "Pereira" }).success).toBe(false);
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
