import { describe, expect, it, vi } from "vitest";

vi.mock("./conversar-fase", () => ({ responderEnFase: vi.fn() }));
vi.mock("@/features/alcance/data/listar-cambios-alcance", () => ({ listarCambiosAlcance: vi.fn() }));
vi.mock("@/features/alcance/data/obtener-alcance-confirmado", () => ({ obtenerAlcanceConfirmado: vi.fn() }));
vi.mock("@/features/ideacion/server/agente-validador", () => ({ validarPerfil: vi.fn() }));
vi.mock("@/features/ideacion/server/consultar-sin-idea", () => ({ herramientasLecturaExpediente: vi.fn() }));
vi.mock("@/features/referencia/server/indice", () => ({ obtenerIndice: vi.fn() }));
vi.mock("@/features/referencia/server/consulta-referencia", () => ({ documentosConsultables: vi.fn(), indiceParaPrompt: vi.fn() }));

import { decisionesDelTurno } from "./conversar-idea";

const sinCambios = { cambios: [], cambiaAlcance: false };

const opciones = { toolCallId: "1", messages: [], context: {} } as never;

describe("decisionesDelTurno", () => {
  it("sin llamadas, el turno solo contesta", () => {
    const d = decisionesDelTurno();
    expect(d.ajuste()).toBeNull();
    expect(d.hallazgos([])).toEqual([]);
  });

  it("guarda la última instrucción para rehacer la idea", async () => {
    const d = decisionesDelTurno();
    await d.herramientas.rehacerIdea.execute!({ instruccion: "Solo Quinchía", ...sinCambios }, opciones);
    await d.herramientas.rehacerIdea.execute!({ instruccion: "Solo Quinchía y Mistrató", ...sinCambios }, opciones);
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

  const conPropuesta = (pasa: boolean, editable = true) => {
    const anotar = vi.fn(() => ({ ok: true, aviso: "Queda como tarjeta" }));
    const proponerIdea = vi.fn(async () => ({ ok: true, aviso: "Queda como tarjeta" }));
    return { anotar, proponerIdea, d: decisionesDelTurno({ registro: { anotar, actual: () => null }, proponerIdea, ideacionId: "i1", editable, pasa: () => pasa }) };
  };

  it("en el chat común, rehacer la idea queda propuesto y no se lanza solo", async () => {
    const { proponerIdea, d } = conPropuesta(true);
    await d.herramientas.rehacerIdea.execute!({ instruccion: "Solo Quinchía", ...sinCambios }, opciones);
    expect(proponerIdea).toHaveBeenCalledWith({ indicaciones: "Solo Quinchía", ...sinCambios, sobre: { id: "i1" } });
    expect(d.ajuste()).toBeNull();
  });

  it("propone aprobar solo una idea en revisión y sin observaciones graves", async () => {
    const lista = conPropuesta(true);
    await lista.d.herramientas.proponerAprobarIdea!.execute!({ nota: null }, opciones);
    expect(lista.anotar).toHaveBeenCalledWith({ tipo: "aprobar_idea", indicaciones: null, sobre: { id: "i1" } });

    for (const { anotar, d } of [conPropuesta(false), conPropuesta(true, false)]) {
      expect(await d.herramientas.proponerAprobarIdea!.execute!({ nota: null }, opciones)).toHaveProperty("error");
      expect(anotar).not.toHaveBeenCalled();
    }
  });

  it("sin propuestas, el chat de Ideación de antes no puede proponer aprobar", () => {
    expect(decisionesDelTurno().herramientas).not.toHaveProperty("proponerAprobarIdea");
  });
});
