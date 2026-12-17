import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import { pasosDe, sinLlamadasEscritas, soloConsultoBiblioteca } from "./pasos";

const mensaje = (parts: unknown[]): UIMessage => ({ id: "1", role: "assistant", parts }) as UIMessage;

describe("pasosDe", () => {
  it("describe búsquedas y lecturas de la biblioteca", () => {
    const pasos = pasosDe(
      mensaje([
        { type: "tool-buscarEnReferencia", toolCallId: "a", state: "output-available", input: { consulta: "autorretencion" }, output: {} },
        {
          type: "tool-leerReferencia",
          toolCallId: "b",
          state: "output-available",
          input: { documento: "manual-operativo-oxi-r" },
          output: { titulo: "Manual Operativo OXI-R" },
        },
        { type: "tool-leerReferencia", toolCallId: "c", state: "input-available", input: { documento: "decreto-1389-2026" } },
        { type: "tool-proponerAccionEtapa", toolCallId: "d", state: "output-available", input: { accion: "idear" }, output: {} },
        { type: "text", text: "Respuesta" },
      ]),
    );
    expect(pasos).toEqual([
      'Buscando "autorretencion" en la biblioteca',
      "Leyendo Manual Operativo OXI-R",
      "Leyendo decreto-1389-2026",
      "Preparando acción para el agente de la etapa",
    ]);
  });

  it("nombra el documento y las tablas que lee del expediente", () => {
    const pasos = pasosDe(
      mensaje([
        { type: "tool-leerExpediente", toolCallId: "a", state: "output-available", input: { documento: "d1" }, output: { titulo: "Ficha.pdf" } },
        { type: "tool-leerExpediente", toolCallId: "b", state: "input-available", input: { documento: "d1" } },
        {
          type: "tool-leerTablasExpediente",
          toolCallId: "c",
          state: "input-available",
          input: { documentos: "ENCUESTA DIAGNÓSTICA_F", encabezado: "nivel de velocidad" },
        },
      ]),
    );
    expect(pasos).toEqual([
      "Leyendo Ficha.pdf",
      "Leyendo un documento del expediente",
      'Leyendo las tablas de "nivel de velocidad" en ENCUESTA DIAGNÓSTICA_F',
    ]);
  });

  it("aguanta la entrada a medio llegar", () => {
    expect(pasosDe(mensaje([{ type: "tool-buscarEnReferencia", toolCallId: "a", state: "input-streaming", input: undefined }]))).toEqual([
      "Buscando en la biblioteca",
    ]);
  });

  it("no mira mensajes del usuario", () => {
    expect(pasosDe({ id: "1", role: "user", parts: [{ type: "text", text: "hola" }] })).toEqual([]);
  });
});

describe("soloConsultoBiblioteca", () => {
  const buscar = { type: "tool-buscarEnReferencia", toolCallId: "a", state: "output-available", input: {}, output: {} };
  const proyecto = { type: "tool-consultarProyecto", toolCallId: "b", state: "output-available", input: {}, output: {} };

  it("es cierto si todas las consultas fueron a la biblioteca", () => {
    expect(soloConsultoBiblioteca(mensaje([buscar, { type: "text", text: "Listo" }]))).toBe(true);
  });

  it("es falso si también consultó un proyecto o no consultó nada", () => {
    expect(soloConsultoBiblioteca(mensaje([buscar, proyecto]))).toBe(false);
    expect(soloConsultoBiblioteca(mensaje([{ type: "text", text: "Hola" }]))).toBe(false);
  });
});

describe("sinLlamadasEscritas", () => {
  it("quita las llamadas escritas como texto, también la que está llegando", () => {
    const texto = "<tool_call> <function=buscarEnReferencia> <parameter=consulta> anticipo </tool_call>\nRespuesta.";
    expect(sinLlamadasEscritas(texto)).toBe("Respuesta.");
    expect(sinLlamadasEscritas("<tool_call> <function=leerRef")).toBe("");
    expect(sinLlamadasEscritas("Sin llamadas.")).toBe("Sin llamadas.");
  });
});
