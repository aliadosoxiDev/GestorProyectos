import { describe, expect, it, vi } from "vitest";
import type { ContextoProyecto } from "../data/obtener-contexto";

vi.mock("@/features/conversaciones/server/generar-documento", () => ({
  documentosDelTurno: vi.fn(),
  REGLAS_DOCUMENTOS: "",
  MAX_SALIDA_CON_DOCUMENTOS: { low: 16_000, medium: 24_000, high: 32_000, xhigh: 64_000, max: 64_000 },
}));
vi.mock("@/lib/ai/models", () => ({
  CACHE: { anthropic: { cacheControl: { type: "ephemeral" } } },
  opcionesAnthropic: () => ({}),
  presupuestoExpediente: async () => ({ maxTokens: 500_000, maxPaginasArchivo: 0, maxBytesArchivo: 0, pdfComoArchivo: false }),
  puedeExigirHerramienta: () => true,
  modeloChat: vi.fn(),
}));
vi.mock("@/features/referencia/server/indice", async () => {
  const { INDICE_PRUEBA } = await import("@test/fixtures/indice-referencia");
  return { obtenerIndice: async () => INDICE_PRUEBA };
});
vi.mock("./descargas", () => ({ descargarConCache: vi.fn() }));
vi.mock("./cartera", () => ({ herramientasCartera: vi.fn(), INSTRUCCIONES_CARTERA: "" }));
vi.mock("@/features/referencia/server/herramientas-referencia", () => ({ herramientasReferencia: vi.fn(), REGLAS_FUERA_DE_LA_BIBLIOTECA: "" }));
vi.mock("./modelo-chat", () => ({ modeloChat: vi.fn() }));
vi.mock("@/features/radicacion/server/herramienta-que-falta", () => ({ herramientaQueFalta: vi.fn(() => ({})), REGLA_QUE_FALTA: "" }));
vi.mock("./paso-final", () => ({ pasoFinal: vi.fn() }));
vi.mock("@/features/proyectos/server/textos-expediente", () => ({
  entradasExpediente: async () => [],
  conTextoGuardado: async (documentos: unknown[]) => documentos,
}));
vi.mock("../data/guardar-mensaje", () => ({ guardarMensaje: vi.fn() }));
vi.mock("@/features/proyectos/server/buscar-fragmentos", () => ({ buscarFragmentos: vi.fn() }));
vi.mock("@/features/proyectos/server/indexar-texto", () => ({ indexarVersion: vi.fn() }));
vi.mock("@/features/proyectos/data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn(async () => []) }));
vi.mock("@/features/proyectos/data/tramo-de-texto", () => ({ tramoDeTexto: vi.fn(async () => null) }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));

const { expedienteGrande, MAX_DOCUMENTOS_COMPLETOS, MAX_TOKENS_COMPLETOS, prepararExpediente } = await import("./responder");
const { CARACTERES_POR_TOKEN } = await import("@/lib/ai/partes-documento");
const { VERSION_EXTRACCION } = await import("@/lib/documentos/extraer-texto");

function proyectoBase(datos: Partial<ContextoProyecto> = {}): ContextoProyecto {
  return {
    id: "6a0c3d1e-2f4b-4c5d-8e9f-0a1b2c3d4e5f",
    nombre: "Disminuir la deserción escolar en secundaria",
    entidad: "Alcaldía de Pueblo Rico",
    contribuyente: null,
    origen: "propio",
    formuladoPor: null,
    descripcion: "Disminuir la deserción escolar en secundaria en Pueblo Rico",
    municipios: ["Pueblo Rico"],
    departamento: "Risaralda",
    estado: "ideacion",
    modalidad: null,
    opcion: null,
    fase: null,
    lineaInversion: null,
    tipoIntervencion: null,
    tipologia: null,
    bpin: null,
    documentos: [],
    ideaciones: [],
    evaluaciones: [],
    formulaciones: [],
    ...datos,
  };
}

describe("prepararExpediente", () => {
  it("funciona sin documentos e incluye la ideación actual cuando existe", async () => {
    const { mensaje } = await prepararExpediente(
      proyectoBase({
        ideaciones: [
          {
            estado: "esperando_revision",
            indicaciones: "Priorizar dotación escolar",
            preguntas: null,
            respuestas: [{ pregunta: "¿Municipio destino?", respuesta: "Pueblo Rico" }],
            perfil: {
              nombre: "Dotación escolar para instituciones educativas de Pueblo Rico",
              resumen: "Mejorar condiciones de permanencia escolar.",
              problema: "Limitada dotación pedagógica en sedes rurales.",
              causas: ["Aulas sin dotación"],
              efectos: ["Deserción escolar"],
              poblacion: { descripcion: "Estudiantes de secundaria", cantidad: 450, fuente: "SIMAT" },
              objetivoGeneral: "Reducir la deserción escolar mediante dotación.",
              objetivosEspecificos: ["Entregar dotación"],
              alternativa: { descripcion: "Dotación integral", productos: ["Aulas dotadas"] },
              localizacion: "Pueblo Rico, Risaralda",
              vinculoEmergencia: null,
              alineacion: [],
              costoEstimado: { rango: "$1.200M - $1.500M", base: "Referencia sectorial" },
              clasificacion: {
                modalidad: "oxi_tradicional",
                lineaInversion: "educacion",
                tipoIntervencion: "dotacion",
                tipologia: null,
                fase: "factibilidad",
                justificacion: "Pueblo Rico es ZOMAC.",
              },
              soportes: [{ documento: "Certificado de matrícula", expide: "Secretaría de Educación", motivo: "Acredita población" }],
              vacios: ["Confirmar sedes exactas"],
              fuentes: [],
            },
            validacion: {
              pasa: true,
              resumen: "Perfil coherente.",
              observaciones: [],
            },
            rondas: 1,
            error: null,
          },
        ],
      }),
    );

    const texto = (mensaje.content as Array<{ text?: string }>)
      .map((p) => p.text ?? "")
      .join("\n");

    expect(texto).toContain("[El expediente todavía no tiene documentos.]");
    expect(texto).toContain("=== IDEACIÓN ACTUAL (esperando_revision) ===");
    expect(texto).toContain("¿Municipio destino? -> Pueblo Rico");
    expect(texto).toContain("Dotación escolar para instituciones educativas de Pueblo Rico");
    expect(texto).toContain("Pueblo Rico es ZOMAC.");
    expect(texto).toContain("Confirmar sedes exactas");
    expect(texto).toContain("BIBLIOTECA DE REFERENCIA");
  });

  it("funciona sin documentos ni ideación previa", async () => {
    const { mensaje, grande } = await prepararExpediente(proyectoBase());
    expect(grande).toBe(false);
    const texto = (mensaje.content as Array<{ text?: string }>)
      .map((p) => p.text ?? "")
      .join("\n");

    expect(texto).toContain("[El expediente todavía no tiene documentos.]");
    expect(texto).not.toContain("=== IDEACIÓN ACTUAL");
    expect(texto).toContain("BIBLIOTECA DE REFERENCIA");
  });
});

describe("expediente grande", () => {
  const documento = (i: number, texto: string | null = "Texto del soporte") => ({
    id: `d${i}`, nombre: `ENCUESTA DIAGNÓSTICA_F - Municipio ${i}.docx`, origen: "manual" as const, createdAt: new Date(), versionId: `v${i}`,
    numero: 1, versionCreadaEn: new Date(), storagePath: "", mimeType: "", tamanoBytes: 0, sha256: null, referencia: null,
    // Un turno carga los metadatos: el largo del texto y no el texto.
    texto: texto === null ? null : { version: VERSION_EXTRACCION, estado: "texto" as const, paginas: 1, caracteres: texto.length, huella: "h" },
  });

  it("decide por cantidad de documentos o por el texto guardado", () => {
    expect(expedienteGrande([documento(1)], 500_000)).toBe(false);
    expect(expedienteGrande(Array.from({ length: MAX_DOCUMENTOS_COMPLETOS + 1 }, (_, i) => documento(i)), 500_000)).toBe(true);
    expect(expedienteGrande([documento(1, "a".repeat(MAX_TOKENS_COMPLETOS * CARACTERES_POR_TOKEN + 3))], 500_000)).toBe(true);
    // Un modelo de poco contexto pasa antes al inventario.
    expect(expedienteGrande([documento(1, "a".repeat(30_000))], 5_000)).toBe(true);
  });

  it("manda el inventario y deja buscable el texto guardado", async () => {
    const documentos = [...Array.from({ length: MAX_DOCUMENTOS_COMPLETOS }, (_, i) => documento(i)), documento(99, null)];
    const { mensaje, expediente, grande } = await prepararExpediente(proyectoBase({ documentos }));
    expect(grande).toBe(true);
    const texto = (mensaje.content as Array<{ text?: string }>).map((p) => p.text ?? "").join("\n");
    expect(texto).toContain(`=== EXPEDIENTE (${documentos.length} documentos) ===`);
    expect(texto).toContain("ENCUESTA DIAGNÓSTICA_F - […].docx, 41 archivos");
    expect(texto).not.toContain("Texto del soporte");
    expect(expediente.buscables).toHaveLength(MAX_DOCUMENTOS_COMPLETOS);
    expect(expediente.sinTexto).toEqual([documentos.at(-1)!.nombre]);
  });
});

describe("turno con expediente grande", () => {
  it("exige una consulta en el primer paso y solo ahí", async () => {
    const { turnoChat } = await import("./responder");
    const { modeloChat } = await import("./modelo-chat");
    vi.mocked(modeloChat).mockResolvedValue({ id: "m", modelo: {} as never, esfuerzo: "medium" });
    const { expedienteBuscable } = await import("@/features/proyectos/server/leer-documento-expediente");
    const turno = (grande: boolean) => turnoChat({
      contexto: { role: "user", content: "Proyecto" },
      ambito: { tipo: "proyecto", proyectoId: "00000000-0000-4000-8000-000000000000", expediente: expedienteBuscable([]), grande, documentos: [], modalidad: null },
      mensajes: [],
    });

    const { opciones } = await turno(true);
    expect(opciones.prepareStep({ stepNumber: 0, messages: [] })).toEqual({ toolChoice: "required" });
    expect(opciones.prepareStep({ stepNumber: 1, messages: [] })).toEqual({});
    expect((await turno(false)).opciones.prepareStep({ stepNumber: 0, messages: [] })).toEqual({});
  });
});
