import { describe, expect, it, vi } from "vitest";
import type { ContextoProyecto } from "../data/obtener-contexto";

vi.mock("@/features/conversaciones/server/generar-documento", () => ({ documentosDelTurno: vi.fn(), REGLAS_DOCUMENTOS: "" }));
vi.mock("@/lib/ai/models", () => ({
  CACHE: { anthropic: { cacheControl: { type: "ephemeral" } } },
  opcionesAnthropic: () => ({}),
  presupuestoExpediente: async () => 500_000,
  modeloChat: vi.fn(),
}));
vi.mock("@/features/referencia/server/indice", async () => {
  const { INDICE } = await import("@/features/referencia/server/referencia");
  return { obtenerIndice: async () => INDICE };
});
vi.mock("./descargas", () => ({ descargarConCache: vi.fn() }));
vi.mock("./cartera", () => ({ herramientasCartera: vi.fn(), INSTRUCCIONES_CARTERA: "" }));
vi.mock("@/features/referencia/server/herramientas-referencia", () => ({ herramientasReferencia: vi.fn(), REGLAS_FUERA_DE_LA_BIBLIOTECA: "" }));
vi.mock("./modelo-chat", () => ({ modeloChat: vi.fn() }));
vi.mock("./paso-final", () => ({ pasoFinal: vi.fn() }));
vi.mock("@/features/proyectos/server/textos-expediente", () => ({
  entradasExpediente: async () => [],
}));
vi.mock("../data/guardar-mensaje", () => ({ guardarMensaje: vi.fn() }));

const { prepararExpediente } = await import("./responder");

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
    const { mensaje } = await prepararExpediente(proyectoBase());
    const texto = (mensaje.content as Array<{ text?: string }>)
      .map((p) => p.text ?? "")
      .join("\n");

    expect(texto).toContain("[El expediente todavía no tiene documentos.]");
    expect(texto).not.toContain("=== IDEACIÓN ACTUAL");
    expect(texto).toContain("BIBLIOTECA DE REFERENCIA");
  });
});
