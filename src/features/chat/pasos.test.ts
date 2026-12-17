import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import type { UIMessageChunk } from "ai";
import {
  AVISO_RESPUESTA_CORTADA, AVISO_SIN_CONSULTA, avisarRespuestaCortada, avisarSinConsulta, conAvisoRespuestaCortada, conAvisoSinConsulta,
  documentosCitados, pasosDe, sinLlamadasEscritas, soloConsultoBiblioteca,
} from "./pasos";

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

describe("citas sin consultar el expediente", () => {
  const documentos = ["Matricula_y_Dotacion_4Perfiles-v3.xlsx", "ENCUESTA DIAGNÓSTICA_F - QUINCHÍA.docx", "CDP.pdf"];
  const inventada = "El proyecto cubre 306 sedes [Matricula_y_Dotacion_4Perfiles-v3.xlsx], pestaña Totales.";

  it("reconoce el documento citado con o sin extensión, tildes ni mayúsculas", () => {
    expect(documentosCitados(inventada, documentos)).toEqual([documentos[0]]);
    expect(documentosCitados("Son 85 sedes [Encuesta diagnostica_F - Quinchia, pág. 3]", documentos)).toEqual([documentos[1]]);
    expect(documentosCitados("Hay 12 encuestas, una por municipio.", documentos)).toEqual([]);
    expect(documentosCitados("Ver [Anexo 1, pág. 52]", documentos)).toEqual([]);
  });

  it("agrega el aviso al mensaje guardado solo si no consultó el expediente", () => {
    const sinConsulta = mensaje([{ type: "text", text: inventada }]);
    expect(conAvisoSinConsulta(sinConsulta, documentos).parts.at(-1)).toEqual({ type: "text", text: AVISO_SIN_CONSULTA });
    const conConsulta = mensaje([
      { type: "tool-calcularTablasExpediente", toolCallId: "a", state: "output-available", input: {}, output: {} },
      { type: "text", text: inventada },
    ]);
    expect(conAvisoSinConsulta(conConsulta, documentos)).toBe(conConsulta);
    // Consultar solo la biblioteca no cuenta como leer el expediente.
    const soloBiblioteca = mensaje([
      { type: "tool-buscarEnReferencia", toolCallId: "b", state: "output-available", input: {}, output: {} },
      { type: "text", text: inventada },
    ]);
    expect(conAvisoSinConsulta(soloBiblioteca, documentos).parts).toHaveLength(3);
  });

  it("muestra el aviso en el stream antes de que termine", async () => {
    const correr = async (chunks: UIMessageChunk[]) => {
      const salida: UIMessageChunk[] = [];
      const stream = new ReadableStream<UIMessageChunk>({
        start(c) {
          chunks.forEach((chunk) => c.enqueue(chunk));
          c.close();
        },
      }).pipeThrough(avisarSinConsulta(documentos));
      const lector = stream.getReader();
      for (let leido = await lector.read(); !leido.done; leido = await lector.read()) salida.push(leido.value);
      return salida;
    };
    const texto: UIMessageChunk[] = [
      { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: inventada }, { type: "text-end", id: "t" },
    ];
    const sinConsulta = await correr([...texto, { type: "finish" }]);
    expect(sinConsulta.map((c) => c.type)).toEqual(["text-start", "text-delta", "text-end", "text-start", "text-delta", "text-end", "finish"]);
    expect(sinConsulta[4]).toMatchObject({ delta: AVISO_SIN_CONSULTA });
    const conConsulta = await correr([{ type: "tool-input-start", toolCallId: "a", toolName: "buscarEnExpediente" }, ...texto, { type: "finish" }]);
    expect(conConsulta.filter((c) => c.type === "text-delta")).toHaveLength(1);
  });
});

describe("respuesta cortada por el máximo de salida", () => {
  const correr = async (chunks: UIMessageChunk[]) => {
    const salida: UIMessageChunk[] = [];
    const stream = new ReadableStream<UIMessageChunk>({
      start(c) {
        chunks.forEach((chunk) => c.enqueue(chunk));
        c.close();
      },
    }).pipeThrough(avisarRespuestaCortada());
    const lector = stream.getReader();
    for (let leido = await lector.read(); !leido.done; leido = await lector.read()) salida.push(leido.value);
    return salida;
  };

  it("avisa en el stream cuando la llamada a generarDocumento quedó a medias", async () => {
    const cortada = await correr([
      { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: "Preparo el borrador." }, { type: "text-end", id: "t" },
      { type: "tool-input-start", toolCallId: "a", toolName: "generarDocumento" },
      { type: "finish", finishReason: "length" },
    ]);
    expect(cortada.filter((c) => c.type === "text-delta").at(-1)).toMatchObject({ delta: AVISO_RESPUESTA_CORTADA });
    expect(cortada.at(-1)?.type).toBe("finish");
  });

  it("no avisa si el turno terminó normal", async () => {
    const normal = await correr([{ type: "finish", finishReason: "stop" }]);
    expect(normal.map((c) => c.type)).toEqual(["finish"]);
  });

  it("guarda el mismo aviso", () => {
    const guardado = conAvisoRespuestaCortada(mensaje([{ type: "text", text: "Preparo el borrador." }]));
    expect(guardado.parts.at(-1)).toEqual({ type: "text", text: AVISO_RESPUESTA_CORTADA });
  });
});
