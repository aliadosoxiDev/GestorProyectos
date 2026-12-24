import { describe, expect, it, vi } from "vitest";

vi.mock("./conversar-fase", () => ({ responderEnFase: vi.fn() }));
vi.mock("@/features/ideacion/server/agente-validador", () => ({ validarPerfil: vi.fn() }));
vi.mock("@/features/ideacion/server/consultar-sin-idea", () => ({ herramientasLecturaExpediente: vi.fn() }));
vi.mock("@/features/referencia/server/indice", () => ({ obtenerIndice: vi.fn() }));
vi.mock("@/features/referencia/server/consulta-referencia", () => ({ documentosConsultables: vi.fn(), indiceParaPrompt: vi.fn() }));

import { decisionesDelTurno } from "./conversar-idea";

const opciones = { toolCallId: "1", messages: [], context: {} } as never;

describe("decisionesDelTurno", () => {
  it("sin llamadas, el turno solo contesta", () => {
    const d = decisionesDelTurno();
    expect(d.ajuste()).toBeNull();
    expect(d.hallazgos([])).toEqual([]);
  });

  it("guarda la última instrucción para rehacer la idea", async () => {
    const d = decisionesDelTurno();
    await d.herramientas.rehacerIdea.execute!({ instruccion: "Solo Quinchía" }, opciones);
    await d.herramientas.rehacerIdea.execute!({ instruccion: "Solo Quinchía y Mistrató" }, opciones);
    expect(d.ajuste()).toBe("Solo Quinchía y Mistrató");
  });

  it("deja solo los hallazgos de páginas consultadas en el turno", async () => {
    const d = decisionesDelTurno();
    await d.herramientas.anotarHallazgos.execute!(
      { hallazgos: [{ dato: "12 municipios afectados", url: "https://www.risaralda.gov.co/a" }, { dato: "Dato de memoria", url: "https://inventada.co/b" }] },
      opciones,
    );
    expect(d.hallazgos([{ url: "https://www.risaralda.gov.co/a", titulo: null }])).toEqual([{ dato: "12 municipios afectados", url: "https://www.risaralda.gov.co/a" }]);
  });
});
