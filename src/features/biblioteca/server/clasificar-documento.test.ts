import { describe, expect, it, vi } from "vitest";

const generateTextMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/ai/models", () => ({
  modelo: vi.fn(async () => "mock-lector"),
  muestreoDeterminista: () => ({}),
  opcionesAnthropic: () => ({}),
}));

vi.mock("ai", async (importOriginal) => {
  const real = await importOriginal<typeof import("ai")>();
  return { ...real, generateText: generateTextMock };
});

const { clasificarDocumentoBiblioteca, fragmentoParaClasificar, normalizarClasificacion } = await import(
  "./clasificar-documento"
);

describe("clasificar documentos de la biblioteca", () => {
  it("normaliza el alcance cuando abarca todas las opciones y limpia signos no permitidos en UI", () => {
    const resultado = normalizarClasificacion(
      {
        titulo: "Concepto tributario — autorretención; OXI-R",
        descripcion: "Concepto del tributarista sobre anticipo; autorretención y retención en la fuente.",
        categoria: "conceptos",
        version: " dic. 2026 ",
        bpin: null,
        proyecto: "No debería guardarse",
        modalidades: ["oxi_reconstruccion"],
        opciones: ["fiducia", "convenio"],
        fases: [],
      },
      "concepto.pdf",
    );

    expect(resultado).toEqual({
      titulo: "Concepto tributario, autorretención, OXI-R",
      descripcion: "Concepto del tributarista sobre anticipo, autorretención y retención en la fuente.",
      categoria: "conceptos",
      version: "dic. 2026",
      bpin: null,
      proyecto: null,
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: null,
    });
  });

  it("usa el nombre del archivo y una descripción base si el modelo devuelve textos demasiado cortos", () => {
    const resultado = normalizarClasificacion(
      {
        titulo: "ab",
        descripcion: "corto",
        categoria: "normativa",
        version: "   ",
        bpin: null,
        proyecto: null,
        modalidades: [],
        opciones: [],
        fases: ["factibilidad"],
      },
      "Manual_Operativo_ART.pdf",
    );

    expect(resultado.titulo).toBe("Manual Operativo ART");
    expect(resultado.descripcion).toBe("Documento de referencia sobre Manual Operativo ART.");
    expect(resultado.version).toBeNull();
    expect(resultado.modalidades).toBeNull();
    expect(resultado.fases).toEqual(["factibilidad"]);
  });

  it("guarda el BPIN solo con dígitos y descarta uno que no lo es", () => {
    const base = {
      titulo: "Rehabilitación de la vía El Peñol, San Rafael",
      descripcion: "Proyecto aprobado de rehabilitación vial en San Rafael, Antioquia.",
      categoria: "aprobados" as const,
      version: null,
      proyecto: null,
      modalidades: [],
      opciones: [],
      fases: [],
    };
    expect(normalizarClasificacion({ ...base, bpin: "2026 0214 0000 11" }, "via.pdf").bpin).toBe("20260214000011");
    expect(normalizarClasificacion({ ...base, bpin: "sin código" }, "via.pdf").bpin).toBeNull();
  });

  it("guarda el proyecto solo en las categorías de proyectos", () => {
    const base = {
      titulo: "Certificado de uso del suelo del predio SENA",
      descripcion: "Certificado firmado del uso del suelo del predio del SENA en Pensilvania.",
      version: null,
      bpin: null,
      proyecto: "  Sede SENA   Alto Oriente de Caldas — Pensilvania ",
      modalidades: [],
      opciones: [],
      fases: [],
    };
    expect(normalizarClasificacion({ ...base, categoria: "propios" }, "uso.pdf").proyecto).toBe(
      "Sede SENA Alto Oriente de Caldas, Pensilvania",
    );
    expect(normalizarClasificacion({ ...base, categoria: "certificados" }, "uso.pdf").proyecto).toBeNull();
  });

  it("recorta documentos extensos conservando el inicio y el final", () => {
    const largo = `${"A".repeat(30_000)}${"B".repeat(10_000)}${"C".repeat(10_000)}`;
    const fragmento = fragmentoParaClasificar(largo);

    expect(fragmento.length).toBeLessThan(largo.length);
    expect(fragmento.startsWith("A".repeat(100))).toBe(true);
    expect(fragmento.endsWith("C".repeat(100))).toBe(true);
    expect(fragmento).toContain("contenido intermedio omitido");
  });

  it("pasa el contenido y la nota opcional al modelo lector y devuelve metadatos normalizados", async () => {
    generateTextMock.mockResolvedValueOnce({
      output: {
        titulo: "Concepto sobre autorretención en OXI-R",
        descripcion: "Explica el tratamiento tributario de la autorretención y el anticipo del impuesto en OXI-R.",
        categoria: "conceptos",
        version: "dic. 2026",
        proyecto: null,
        modalidades: ["oxi_reconstruccion"],
        opciones: [],
        fases: [],
      },
    });

    const salida = await clasificarDocumentoBiblioteca({
      documentoId: "doc-1",
      archivo: "concepto.pdf",
      texto: "Concepto tributario sobre autorretención en Obras por Impuestos para la Reconstrucción.",
      nota: "Concepto del tributarista, dic. 2026",
      proyectosExistentes: [{ categoria: "propios", proyecto: "Sede SENA Alto Oriente de Caldas en Pensilvania" }],
    });

    expect(generateTextMock).toHaveBeenCalledOnce();
    const llamada = generateTextMock.mock.calls[0][0];
    expect(llamada.prompt).toContain("Nota del usuario: Concepto del tributarista, dic. 2026");
    expect(llamada.prompt).toContain("- Sede SENA Alto Oriente de Caldas en Pensilvania (propios)");
    expect(salida).toMatchObject({
      titulo: "Concepto sobre autorretención en OXI-R",
      categoria: "conceptos",
      version: "dic. 2026",
      bpin: null,
      modalidades: ["oxi_reconstruccion"],
      opciones: null,
      fases: null,
    });
  });
});
