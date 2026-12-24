import { describe, expect, it } from "vitest";
import { z } from "zod";
import { MAX_TAMANO_DOCUMENTO, tipoDeArchivo } from "./domain/archivos-admitidos";
import { archivoSchema, crearProyectoSchema, datosRegistroSchema, registrarDocumentoSchema } from "./schemas";

const UUID = "3f6c2a1e-8b4d-4c2a-9e1f-1a2b3c4d5e6f";

const BASE = {
  estado: "expediente" as const,
  origen: "propio" as const,
  nombre: "Puente vereda El Retiro",
  entidad: "Gobernación de Risaralda",
  modalidad: "oxi_reconstruccion" as const,
  opcion: "fiducia" as const,
  fase: "factibilidad" as const,
  lineaInversion: "transporte" as const,
  tipoIntervencion: "obra" as const,
};

describe("crearProyectoSchema", () => {
  it("guarda quién formuló el proyecto solo si es externo", () => {
    expect(crearProyectoSchema.parse({ ...BASE, origen: "externo", formuladoPor: " Alcaldía de Apía " }).formuladoPor).toBe("Alcaldía de Apía");
    expect(crearProyectoSchema.parse({ ...BASE, origen: "propio", formuladoPor: "Alcaldía de Apía" }).formuladoPor).toBeNull();
  });

  it("solo admite las etapas del asistente: ideación y el paso a estructuración", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, estado: "ideacion", descripcion: "Falta conectividad rural" }).success).toBe(true);
    expect(crearProyectoSchema.safeParse({ ...BASE, estado: "en_formulacion" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, estado: "radicado" }).success).toBe(false);
  });

  it("en ideación basta con la necesidad: la clasificación normativa y la entidad quedan en null", () => {
    const datos = crearProyectoSchema.parse({
      estado: "ideacion",
      origen: "propio",
      nombre: "Dotación de computadores para sedes rurales",
      descripcion: "Las sedes rurales de Mistrató no tienen computadores",
      modalidad: "",
      opcion: "",
      fase: "",
      lineaInversion: "",
      tipoIntervencion: "",
      entidad: "",
    });
    expect(datos).toMatchObject({ modalidad: null, opcion: null, fase: null, lineaInversion: null, tipoIntervencion: null, tipologia: null, entidad: null });
  });

  it("en ideación exige la necesidad que atiende", () => {
    const r = crearProyectoSchema.safeParse({ estado: "ideacion", origen: "propio", nombre: "Dotación rural" });
    expect(r.success).toBe(false);
    expect(r.error && Object.keys(z.flattenError(r.error).fieldErrors)).toEqual(["descripcion"]);
  });

  it("fuera de ideación exige la clasificación normativa y la entidad", () => {
    const r = crearProyectoSchema.safeParse({ estado: "expediente", origen: "propio", nombre: "Dotación rural" });
    expect(r.success).toBe(false);
    expect(r.error && Object.keys(z.flattenError(r.error).fieldErrors).sort()).toEqual(
      ["entidad", "fase", "lineaInversion", "modalidad", "opcion", "tipoIntervencion"],
    );
  });

  it("recorta espacios y convierte opcionales vacíos en null", () => {
    const datos = crearProyectoSchema.parse({
      estado: "expediente",
      origen: "propio",
      nombre: "  Puente vereda El Retiro ",
      entidad: "Gobernación de Risaralda",
      contribuyente: "  ",
      departamento: "Risaralda",
      municipios: ["Apía", "Balboa", "Apía"],
      descripcion: "  ",
      modalidad: "oxi_tradicional",
      opcion: "convenio",
      fase: "prefactibilidad",
      lineaInversion: "transporte",
      tipoIntervencion: "dotacion",
      bpin: " 2025000040013 ",
    });
    expect(datos).toEqual({
      estado: "expediente",
      origen: "propio",
      formuladoPor: null,
      nombre: "Puente vereda El Retiro",
      entidad: "Gobernación de Risaralda",
      contribuyente: null,
      departamento: "Risaralda",
      municipios: ["Apía", "Balboa"],
      descripcion: null,
      modalidad: "oxi_tradicional",
      opcion: "convenio",
      fase: "prefactibilidad",
      lineaInversion: "transporte",
      tipoIntervencion: "dotacion",
      tipologia: null,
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
    expect(crearProyectoSchema.safeParse({ ...ordinaria, lineaInversion: "educacion", tipologia: "educacion_computo_tic" }).success).toBe(true);
  });

  it("exige la tipología en las líneas que la distinguen, y solo una de la línea", () => {
    const educacion = { ...BASE, lineaInversion: "educacion" as const, tipoIntervencion: "dotacion" as const };
    expect(crearProyectoSchema.safeParse(educacion).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...educacion, tipologia: "" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...educacion, tipologia: "educacion_computo_tic" }).data?.tipologia).toBe("educacion_computo_tic");
    expect(crearProyectoSchema.safeParse({ ...educacion, tipologia: "no_existe" }).success).toBe(false);
    // Transporte no tiene tipologías: no lleva ninguna.
    expect(crearProyectoSchema.safeParse({ ...BASE, tipologia: "educacion_computo_tic" }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, tipologia: "" }).data?.tipologia).toBeNull();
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

  it("acepta nombres largos de proyecto sin tope de 300 caracteres", () => {
    const nombreLargo = `Dotación de infraestructura y equipamiento tecnológico para sedes educativas rurales de ${"Apía, Balboa, Belén de Umbría, Dosquebradas, Guática, La Celia, La Virginia, Marsella, Mistrató, Pueblo Rico, Quinchía, Santa Rosa de Cabal, Santuario, ".repeat(3)}en Risaralda`;
    expect(nombreLargo.length).toBeGreaterThan(300);
    expect(crearProyectoSchema.parse({ ...BASE, nombre: nombreLargo }).nombre).toBe(nombreLargo);
    expect(datosRegistroSchema.parse({ nombre: nombreLargo }).nombre).toBe(nombreLargo);
  });

  it("acepta departamento y municipios del catálogo", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, departamento: "Risaralda", municipios: ["Pereira"] }).success).toBe(true);
    expect(crearProyectoSchema.safeParse({ ...BASE, departamento: "Risaralda", municipios: ["Apía", "Quinchía"] }).success).toBe(true);
  });

  it("sin municipios queda una lista vacía", () => {
    expect(crearProyectoSchema.parse(BASE).municipios).toEqual([]);
  });

  it("rechaza un departamento fuera del catálogo", () => {
    const r = crearProyectoSchema.safeParse({ ...BASE, departamento: "Risaraldá" });
    expect(r.success).toBe(false);
  });

  it("rechaza un municipio de otro departamento o sin departamento", () => {
    expect(crearProyectoSchema.safeParse({ ...BASE, departamento: "Caldas", municipios: ["Pereira"] }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, departamento: "Risaralda", municipios: ["Apía", "Manizales"] }).success).toBe(false);
    expect(crearProyectoSchema.safeParse({ ...BASE, municipios: ["Pereira"] }).success).toBe(false);
  });
});

describe("datosRegistroSchema", () => {
  it("acepta nombre, BPIN, contribuyente y fecha de radicación", () => {
    expect(
      datosRegistroSchema.parse({ nombre: " Nombre MGA ", nombreCorto: " Conectividad ", bpin: "2025000040013", contribuyente: "Empresa S.A.", radicadoEn: "2026-12-01" }),
    ).toEqual({ nombre: "Nombre MGA", nombreCorto: "Conectividad", bpin: "2025000040013", contribuyente: "Empresa S.A.", radicadoEn: "2026-12-01" });
  });

  it("deja la radicación vacía en null y rechaza fechas inválidas o futuras", () => {
    expect(datosRegistroSchema.parse({ nombre: "Nombre MGA", radicadoEn: "" }).radicadoEn).toBeNull();
    expect(datosRegistroSchema.safeParse({ nombre: "Nombre MGA", radicadoEn: "2026-13-40" }).success).toBe(false);
    expect(datosRegistroSchema.safeParse({ nombre: "Nombre MGA", radicadoEn: "2999-01-01" }).success).toBe(false);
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
