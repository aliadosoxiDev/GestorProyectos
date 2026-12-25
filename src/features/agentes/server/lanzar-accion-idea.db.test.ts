import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("@/inngest/client", () => ({ inngest: { send } }));
vi.mock("@/features/mga/server/armar-modelo-mga", () => ({ armarModeloMgaSinBloquear: vi.fn() }));
vi.mock("@/features/formatos/server/preparar-formatos-idea", () => ({ prepararFormatosIdea: vi.fn() }));
vi.mock("@/features/evaluaciones/server/lanzar-evaluacion", () => ({ lanzarEvaluacion: vi.fn(), motivoParaNoEvaluar: vi.fn() }));
vi.mock("@/features/evaluaciones/server/revisar-evaluacion", () => ({ revisarEvaluacionDe: vi.fn() }));
vi.mock("@/features/formulacion/server/lanzar-formulacion", () => ({ redactarDocumento: vi.fn() }));
vi.mock("@/features/formulacion/server/revisar-formulacion", () => ({ revisarDocumento: vi.fn() }));
vi.mock("@/features/presupuesto/server/lanzar-armado", () => ({ lanzarArmado: vi.fn() }));
vi.mock("@/features/radicacion/server/declarar-listo", () => ({ declararListo: vi.fn() }));

import { db } from "@/db";
import { ideaciones, mensajesFase, proyectos, type AccionMensajeFase } from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearIdeacion } from "@/features/ideacion/data/crear-ideacion";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { listarMensajesHiloFase } from "../data/listar-mensajes-hilo-fase";
import { lanzarAccionFase } from "./lanzar-accion";

async function preparar(conIdea = true) {
  const autor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto({ estado: "ideacion" });
  const { id: hiloId } = await asegurarHiloPrincipal({ proyectoId, fase: "ideacion", creadoPor: autor });
  let ideacionId: string | null = null;
  if (conIdea) {
    ideacionId = (await crearIdeacion({ proyectoId, iniciadaPor: autor, indicaciones: null, basadaEn: null, respuestas: [], hiloId })).id;
    await db.update(ideaciones).set({ estado: "esperando_revision", perfil: perfilBase }).where(eq(ideaciones.id, ideacionId));
  }
  return { autor, proyectoId, hiloId, ideacionId };
}

const accion = (tipo: "idear" | "aprobar_idea", id: string | null): AccionMensajeFase => ({
  tipo, indicaciones: "Solo Quinchía", ...(id ? { sobre: { id } } : {}), confirmacion: null, lanzada: null,
});
const versiones = (proyectoId: string) =>
  db.select().from(ideaciones).where(eq(ideaciones.proyectoId, proyectoId)).orderBy(desc(ideaciones.createdAt));

describe("las acciones de Ideación que se confirman en el chat, contra Postgres", () => {
  beforeEach(() => send.mockReset());

  it("idea por primera vez con las indicaciones propuestas", async () => {
    const { autor, proyectoId, hiloId } = await preparar(false);
    expect(await lanzarAccionFase({ proyectoId, hiloId, autor, accion: accion("idear", null) })).toEqual({ lanzada: true });
    expect(await versiones(proyectoId)).toMatchObject([{ estado: "pendiente", basadaEn: null, indicaciones: "Solo Quinchía", hiloId, iniciadaPor: autor }]);
    expect(send).toHaveBeenCalledOnce();
  });

  it("rehace la idea en revisión: la anterior queda con ajustes pedidos, y confirmar dos veces no abre otra", async () => {
    const { autor, proyectoId, hiloId, ideacionId } = await preparar();
    const pedido = { proyectoId, hiloId, autor, accion: accion("idear", ideacionId) };
    expect(await lanzarAccionFase(pedido)).toEqual({ lanzada: true });
    expect(await lanzarAccionFase(pedido)).toMatchObject({ lanzada: false });
    expect(await versiones(proyectoId)).toMatchObject([
      { estado: "pendiente", basadaEn: ideacionId },
      { id: ideacionId, estado: "rechazada", comentarioRevision: "Solo Quinchía", revisadaPor: autor },
    ]);
  });

  it("no idea desde cero si ya hay una idea, ni fuera de Ideación", async () => {
    const { autor, proyectoId, hiloId, ideacionId } = await preparar();
    expect(await lanzarAccionFase({ proyectoId, hiloId, autor, accion: accion("idear", null) })).toMatchObject({ lanzada: false });
    await db.update(proyectos).set({ estado: "expediente" }).where(eq(proyectos.id, proyectoId));
    expect(await lanzarAccionFase({ proyectoId, hiloId, autor, accion: accion("idear", ideacionId) })).toMatchObject({ lanzada: false });
    expect(await versiones(proyectoId)).toHaveLength(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("aprueba la idea una sola vez, y nunca la de otro proyecto", async () => {
    const { autor, proyectoId, hiloId, ideacionId } = await preparar();
    const ajena = await preparar();
    expect(await lanzarAccionFase({ proyectoId, hiloId, autor, accion: accion("aprobar_idea", ajena.ideacionId) })).toMatchObject({ lanzada: false });
    expect(await versiones(ajena.proyectoId)).toMatchObject([{ estado: "esperando_revision" }]);

    const pedido = { proyectoId, hiloId, autor, accion: accion("aprobar_idea", ideacionId) };
    expect(await lanzarAccionFase(pedido)).toEqual({ lanzada: true });
    expect(await lanzarAccionFase(pedido)).toMatchObject({ lanzada: false });
    expect(await versiones(proyectoId)).toMatchObject([{ estado: "aprobada", revisadaPor: autor }]);
    expect(send).toHaveBeenCalledOnce();
  });

  it("marca en el historial lo que se habló sobre otra versión de la idea", async () => {
    const { autor, proyectoId, hiloId, ideacionId } = await preparar();
    const mensaje = (texto: string, minuto: number, idea: string | null, datos: object) =>
      db.insert(mensajesFase).values({ id: crypto.randomUUID(), hiloId, de: "equipo", texto, autor, ideacionId: idea, datos, createdAt: new Date(2026, 0, 1, 0, minuto) });
    await mensaje("antes", 1, null, { etapa: "ideacion" });
    await mensaje("sobre la primera", 2, ideacionId, { etapa: "ideacion" });
    await lanzarAccionFase({ proyectoId, hiloId, autor, accion: accion("idear", ideacionId) });
    const [nueva] = await versiones(proyectoId);
    await db.update(ideaciones).set({ estado: "esperando_revision", perfil: perfilBase }).where(eq(ideaciones.id, nueva.id));
    await mensaje("sobre la nueva", 3, nueva.id, { etapa: "ideacion" });
    await mensaje("después", 4, null, { etapa: "estructuracion" });

    expect((await listarMensajesHiloFase(hiloId)).map((m) => m.texto)).toEqual([
      "[Antes de que hubiera una idea] antes",
      `[Sobre una versión anterior de la idea, «${perfilBase.nombre}»] sobre la primera`,
      "sobre la nueva",
      "después",
    ]);
  });
});
