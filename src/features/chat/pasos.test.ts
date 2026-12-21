import type { UIMessage } from "ai";
import { describe, expect, it } from "vitest";
import type { UIMessageChunk } from "ai";
import { AVISO_RESPUESTA_CORTADA, avisarRespuestaCortada, conAvisoRespuestaCortada, pasosDe, sinLlamadasEscritas, soloConsultoBiblioteca } from "./pasos";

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
        { type: "text", text: "Respuesta" },
      ]),
    );
    expect(pasos).toEqual([
      'Buscando "autorretencion" en la biblioteca',
      "Leyendo Manual Operativo OXI-R",
      "Leyendo decreto-1389-2026",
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

  it("describe consultas de honorarios y precios de referencia", () => {
    expect(
      pasosDe(
        mensaje([
          { type: "tool-consultar_honorarios", toolCallId: "h", state: "output-available", input: { departamento: "Risaralda", cargo: "ingeniero civil" }, output: {} },
          { type: "tool-consultar_acuerdo_marco", toolCallId: "a", state: "input-available", input: { consulta: "aula primaria", municipio: "Pereira" } },
        ]),
      ),
    ).toEqual([
      "Consultando Honorarios de la gobernación en SECOP II, ingeniero civil, Risaralda",
      "Consultando Acuerdo marco de dotaciones escolares, aula primaria, Pereira",
    ]);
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
