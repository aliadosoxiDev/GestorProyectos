import { describe, expect, it, vi } from "vitest";
import type { ProyectoCartera } from "../data/obtener-cartera";

// Sin entorno, base ni consultas a la red.
vi.mock("@/lib/ai/models", () => ({ CACHE: { anthropic: { cacheControl: { type: "ephemeral" } } } }));
vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/ai/herramientas/datos-abiertos", () => ({
  consultarSocrata: async (url: URL) => {
    const contrato = { v: "24000000", d: "6 Mes(es)", n: "profesional" };
    if (!url.searchParams.get("$select")?.includes("id_contrato")) return [contrato];
    return [{
      ...contrato, d: "10 Dia(s)", id_contrato: "CO1.PCCNTR.1",
      fecha_de_firma: "2026-02-01", objeto_del_contrato: "INGENIERO CIVIL",
    }];
  },
}));
vi.mock("../data/obtener-detalle-cartera", () => ({ obtenerDetalleCartera: vi.fn() }));
vi.mock("../data/buscar-proyectos-por-referencia", () => ({ buscarProyectosPorReferencia: vi.fn() }));
vi.mock("../data/obtener-cartera", () => ({ MAX_PROYECTOS_CARTERA: 150 }));
vi.mock("@/features/referencia/server/indice", () => ({ obtenerIndice: vi.fn(), leerTexto: vi.fn() }));

const { PAGINA_SECOP_II } = await import("@/lib/ai/herramientas/honorarios");
const { MAX_DOCUMENTOS_RESUMEN, prepararCartera, herramientasCartera } = await import("./cartera");
const { INDICE_PRUEBA: INDICE } = await import("@test/fixtures/indice-referencia");

const HOY = new Date("2026-12-03T12:00:00Z");

function proyecto(datos: Partial<ProyectoCartera> = {}): ProyectoCartera {
  return {
    id: "6a0c3d1e-2f4b-4c5d-8e9f-0a1b2c3d4e5f",
    nombre: "IA local para Colegios",
    entidad: "Gobernación de Risaralda",
    contribuyente: null,
    origen: null,
    formuladoPor: null,
    municipios: ["Dosquebradas"],
    otrosTerritorios: [],
    departamento: "Risaralda",
    estado: "en_revision",
    modalidad: "oxi_tradicional",
    opcion: "fiducia",
    fase: "factibilidad",
    lineaInversion: null,
    tipologia: null,
    bpin: null,
    idMga: null,
    radicadoEn: null,
    createdAt: new Date("2026-12-01T00:00:00Z"),
    updatedAt: new Date("2026-12-03T00:00:00Z"),
    documentos: [{ nombre: "Certificado CDP.pdf" }],
    evaluaciones: [],
    ...datos,
  };
}

/** Las partes del mensaje: siempre son de texto. */
const partes = (p: ProyectoCartera[]) => prepararCartera(p, INDICE, HOY).content as { text: string; providerOptions?: unknown }[];
const textoDe = (p: ProyectoCartera[]) => partes(p).map((c) => c.text).join("\n");

describe("prepararCartera", () => {
  it("resume cada proyecto con su estado del tablero, documentos y fecha de hoy", () => {
    const texto = textoDe([proyecto()]);
    expect(texto).toContain("Fecha de hoy: 2026-12-03");
    expect(texto).toContain("IA local para Colegios (sin BPIN ni ID MGA, nombre tentativo)");
    expect(texto).not.toContain("6a0c3d1e");
    expect(texto).toContain("Estado: Estructuración, revisión humana");
    expect(texto).toContain("Documentos (1, el más reciente primero): Certificado CDP.pdf.");
    expect(texto).toContain("Sin evaluación vigente.");
    expect(texto).toContain("BIBLIOTECA DE REFERENCIA");
  });

  it("cuenta los veredictos de la última evaluación sin los que no aplican", () => {
    const resultados = (["cumple", "cumple", "parcial", "no_cumple", "no_aplica"] as const).map((veredicto) => ({ veredicto }));
    const texto = textoDe([
      proyecto({ evaluaciones: [{ estado: "esperando_revision", createdAt: new Date("2026-12-02T00:00:00Z"), resultados }] }),
    ]);
    expect(texto).toContain("cumplen 2 de 4 requisitos, 1 parciales, 1 no cumplen, 1 no aplican");
  });

  it("recorta la lista de documentos y remite a consultarProyecto", () => {
    const documentos = Array.from({ length: MAX_DOCUMENTOS_RESUMEN + 3 }, (_, i) => ({ nombre: `doc-${i}.pdf` }));
    const texto = textoDe([proyecto({ documentos })]);
    expect(texto).toContain(`Documentos (${MAX_DOCUMENTOS_RESUMEN + 3}, el más reciente primero):`);
    expect(texto).toContain(`doc-${MAX_DOCUMENTOS_RESUMEN - 1}.pdf y 3 más (la lista completa con consultarProyecto)`);
    expect(texto).not.toContain(`doc-${MAX_DOCUMENTOS_RESUMEN}.pdf`);
  });

  it("avisa cuando no hay proyectos", () => {
    expect(textoDe([])).toContain("Todavía no hay proyectos registrados.");
  });

  it("pone el índice antes que la cartera, cada uno con su punto de caché", () => {
    const [indice, cartera] = partes([proyecto()]);
    expect(indice?.text).toContain("BIBLIOTECA DE REFERENCIA");
    expect(cartera?.text).toContain("CARTERA DE PROYECTOS");
    expect(indice?.providerOptions).toBeTruthy();
    expect(cartera?.providerOptions).toBeTruthy();
  });

  it("identifica por BPIN, beneficiaria, contribuyente y municipios", () => {
    const texto = textoDe([proyecto({ bpin: "2025000040013", contribuyente: "Empresa S.A.", municipios: ["Apía", "Balboa"] })]);
    expect(texto).toContain("IA local para Colegios (BPIN 2025000040013)");
    expect(texto).toContain("Beneficiaria: Gobernación de Risaralda. Municipios (2): Apía, Balboa. Departamento: Risaralda. Contribuyente: Empresa S.A.");
  });

  it("da el vencimiento del plazo de revisión de un proyecto radicado", () => {
    const texto = textoDe([
      proyecto({ estado: "radicado", modalidad: "oxi_reconstruccion", radicadoEn: new Date("2026-12-01T17:00:00Z") }),
    ]);
    expect(texto).toContain("Radicado 2026-12-01. Plazo máximo de revisión (15 días hábiles según el manual)");
  });
});

it("cita SECOP y separa la referencia general cuando el único contrato del cargo dura menos de un mes", async () => {
  const herramientas = herramientasCartera();
  const resultado = await herramientas.consultar_honorarios.execute!(
    { municipio: "Pereira", cargo: "ingeniero civil" },
    { toolCallId: "h", messages: [], context: {} },
  );
  expect(resultado).toMatchObject({
    departamento: "Risaralda", url: PAGINA_SECOP_II, contratosConCargo: 0,
    honorarios: expect.stringContaining("Sin contratos válidos para el cargo ingeniero civil en Risaralda"),
  });
  expect(resultado).toMatchObject({ honorarios: expect.stringContaining("| Profesional | 1 | 4.000.000") });
});
