import { beforeEach, describe, expect, it, vi } from "vitest";

const { estaEsperandoRevision, estadoEvaluacionDe, registrarRevision, obtenerPresupuesto, enviar } = vi.hoisted(() => ({
  estaEsperandoRevision: vi.fn(),
  estadoEvaluacionDe: vi.fn(),
  registrarRevision: vi.fn(),
  obtenerPresupuesto: vi.fn(),
  enviar: vi.fn(),
}));

vi.mock("@/features/evaluaciones/data/esta-esperando-revision", () => ({ estaEsperandoRevision, estadoEvaluacionDe }));
vi.mock("@/features/evaluaciones/data/registrar-revision", () => ({ registrarRevision }));
vi.mock("@/features/presupuesto/data/obtener-presupuesto", () => ({ obtenerPresupuesto }));
vi.mock("@/inngest/client", async () => {
  const { Inngest } = await import("inngest");
  return { inngest: Object.assign(new Inngest({ id: "prueba" }), { send: enviar }) };
});

import { revisarEvaluacionDe } from "@/features/evaluaciones/server/revisar-evaluacion";
import { registrarDecisionFn } from "./registrar-decision";

const EVAL_ID = "00000000-0000-4000-8000-000000000001";
const PROY_ID = "00000000-0000-4000-8000-000000000002";
const REV_ID = "00000000-0000-4000-8000-000000000003";

type Paso = { run: ReturnType<typeof vi.fn>; sendEvent: ReturnType<typeof vi.fn> };

const correr = (data: Record<string, unknown>, step: Paso) =>
  (registrarDecisionFn as unknown as { fn: (ctx: unknown) => Promise<unknown> }).fn({ event: { data }, step });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("registrarDecisionFn y revisarEvaluacionDe", () => {
  it("no pone id fijo ni idempotency en la decisión y escucha tanto evaluacion/decision como evaluacion/revisada", async () => {
    const opts = (registrarDecisionFn as unknown as { opts: { idempotency?: string; triggers?: { event?: string }[] } }).opts;
    expect(opts.idempotency).toBeUndefined();
    const eventos = (opts.triggers ?? []).map((t) => t.event);
    expect(eventos).toEqual(expect.arrayContaining(["evaluacion/decision", "evaluacion/revisada"]));

    estaEsperandoRevision.mockResolvedValue({ proyectoId: PROY_ID });
    obtenerPresupuesto.mockResolvedValue(null);
    enviar.mockResolvedValue({});

    const motivo = await revisarEvaluacionDe({
      evaluacionId: EVAL_ID,
      aprobada: true,
      comentario: "Reintento tras fallo previo",
      revisorId: REV_ID,
    });
    expect(motivo).toBeNull();
    expect(enviar).toHaveBeenCalledTimes(1);
    const eventoEnviado = enviar.mock.calls[0][0] as { name: string; id?: string };
    expect(eventoEnviado.name).toBe("evaluacion/decision");
    expect(eventoEnviado.id).toBeUndefined();
  });

  it("día 31: registra una aprobación sin depender de waitForEvent y pide formatos con id determinístico", async () => {
    estadoEvaluacionDe.mockResolvedValue({ proyectoId: PROY_ID, estado: "esperando_revision" });
    registrarRevision.mockResolvedValue(true);
    const step: Paso = { run: vi.fn((_id: string, fn: () => unknown) => fn()), sendEvent: vi.fn() };

    const res = await correr({ evaluacionId: EVAL_ID, aprobada: true, comentario: "Ok en día 31", revisorId: REV_ID }, step);

    expect(res).toEqual({ proyectoId: PROY_ID });
    expect(registrarRevision).toHaveBeenCalledWith({
      evaluacionId: EVAL_ID,
      proyectoId: PROY_ID,
      aprobada: true,
      comentario: "Ok en día 31",
      revisorId: REV_ID,
    });
    expect(step.sendEvent).toHaveBeenCalledTimes(1);
    expect(step.sendEvent).toHaveBeenCalledWith(
      "llenar-formatos",
      expect.objectContaining({
        name: "formatos/solicitados",
        data: { proyectoId: PROY_ID },
        id: `formatos-evaluacion-${EVAL_ID}`,
      }),
    );
  });

  it("si el paso se repite tras haber guardado la aprobación en BD, sigue pidiendo los formatos con el mismo id", async () => {
    // Simula caída justo después de escribir en BD: al reintentar el paso sin memoria, la evaluación ya está aprobada.
    estadoEvaluacionDe.mockResolvedValue({ proyectoId: PROY_ID, estado: "aprobada" });
    const step: Paso = { run: vi.fn((_id: string, fn: () => unknown) => fn()), sendEvent: vi.fn() };

    const res = await correr({ evaluacionId: EVAL_ID, aprobada: true, comentario: null, revisorId: REV_ID }, step);

    expect(res).toEqual({ proyectoId: PROY_ID });
    expect(registrarRevision).not.toHaveBeenCalled();
    expect(step.sendEvent).toHaveBeenCalledWith(
      "llenar-formatos",
      expect.objectContaining({
        name: "formatos/solicitados",
        data: { proyectoId: PROY_ID },
        id: `formatos-evaluacion-${EVAL_ID}`,
      }),
    );
  });

  it("al rechazar registra la decisión y no pide formatos; si ya estaba rechazada tampoco los pide", async () => {
    estadoEvaluacionDe.mockResolvedValue({ proyectoId: PROY_ID, estado: "esperando_revision" });
    registrarRevision.mockResolvedValue(true);
    const step: Paso = { run: vi.fn((_id: string, fn: () => unknown) => fn()), sendEvent: vi.fn() };

    expect(await correr({ evaluacionId: EVAL_ID, aprobada: false, comentario: "Falta soporte", revisorId: REV_ID }, step)).toEqual({
      proyectoId: PROY_ID,
    });
    expect(step.sendEvent).not.toHaveBeenCalled();

    // Si después llega una aprobación cuando ya quedó rechazada, no pide formatos.
    estadoEvaluacionDe.mockResolvedValue({ proyectoId: PROY_ID, estado: "rechazada" });
    expect(await correr({ evaluacionId: EVAL_ID, aprobada: true, comentario: null, revisorId: REV_ID }, step)).toEqual({
      proyectoId: null,
    });
    expect(step.sendEvent).not.toHaveBeenCalled();
  });

  it("si falla el envío de formatos, el reintento con paso memoizado no registra dos veces y reutiliza el mismo id", async () => {
    estadoEvaluacionDe.mockResolvedValue({ proyectoId: PROY_ID, estado: "esperando_revision" });
    registrarRevision.mockResolvedValue(true);
    const memoria = new Map<string, unknown>();
    const sendEvent = vi
      .fn()
      .mockRejectedValueOnce(new Error("timeout de red"))
      .mockResolvedValueOnce(undefined);
    const step: Paso = {
      run: vi.fn(async (id: string, fn: () => Promise<unknown>) => {
        if (memoria.has(id)) return memoria.get(id);
        const valor = await fn();
        memoria.set(id, valor);
        return valor;
      }),
      sendEvent,
    };

    const datos = { evaluacionId: EVAL_ID, aprobada: true, comentario: null, revisorId: REV_ID };
    await expect(correr(datos, step)).rejects.toThrow("timeout de red");
    await expect(correr(datos, step)).resolves.toEqual({ proyectoId: PROY_ID });

    expect(registrarRevision).toHaveBeenCalledTimes(1);
    expect(sendEvent).toHaveBeenCalledTimes(2);
    expect(sendEvent.mock.calls[0][1].id).toBe(`formatos-evaluacion-${EVAL_ID}`);
    expect(sendEvent.mock.calls[1][1].id).toBe(`formatos-evaluacion-${EVAL_ID}`);
  });
});
