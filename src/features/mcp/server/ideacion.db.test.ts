import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { cambiosAlcance, hilos, ideaciones, type PreguntaIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";

const enviar = vi.hoisted(() => vi.fn());
vi.mock("@/inngest/client", () => ({ inngest: { send: enviar } }));

import { herramientasMcp } from "./herramientas";

const proyecto = "Aulas de prueba";
let proyectoId: string;
let usuarioId: string;

const usar = (nombre: string, entrada: object = {}) =>
  herramientasMcp().find((h) => h.nombre === nombre)!.ejecutar({ proyecto, ...entrada }, usuarioId);
const versiones = () => db.select().from(ideaciones).where(eq(ideaciones.proyectoId, proyectoId)).orderBy(desc(ideaciones.createdAt));
const conIdea = (estado: "esperando_revision" | "aprobada") =>
  db.insert(ideaciones).values({ proyectoId, estado, perfil: perfilBase, createdAt: new Date(Date.now() - 60_000) }).returning();

beforeEach(async () => {
  enviar.mockReset().mockResolvedValue({});
  usuarioId = await crearUsuario();
  proyectoId = (await crearProyecto({ nombre: proyecto, estado: "ideacion" })).id;
});

describe("idear", () => {
  it("lanza la primera idea en el chat principal, a nombre de quien conectó Claude", async () => {
    expect(await usar("idear", { indicaciones: "Solo sedes rurales" })).toMatchObject({ lanzada: true });
    const [idea] = await versiones();
    expect(idea).toMatchObject({ estado: "pendiente", iniciadaPor: usuarioId, indicaciones: "Solo sedes rurales", basadaEn: null });
    const [hilo] = await db.select().from(hilos).where(eq(hilos.proyectoId, proyectoId));
    expect(hilo).toMatchObject({ id: idea.hiloId, principal: true, fase: "ideacion" });
    expect(enviar).toHaveBeenCalledTimes(1);

    // Otra llamada mientras Hugo trabaja no paga una segunda corrida.
    expect(await usar("idear")).toMatchObject({ error: expect.stringContaining("ya está trabajando") });
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("no rehace una idea sin que lo pidan ni sin decir qué cambia", async () => {
    await conIdea("esperando_revision");
    expect(await usar("idear", { indicaciones: "Más corta" })).toMatchObject({ error: expect.stringContaining("en revisión") });
    expect(await usar("idear", { rehacer: true })).toMatchObject({ error: expect.stringContaining("qué debe cambiar") });
    expect(await versiones()).toHaveLength(1);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("al rehacerla, la que estaba en revisión queda con ajustes pedidos y la aprobada no se toca", async () => {
    const [enRevision] = await conIdea("esperando_revision");
    expect(await usar("idear", { rehacer: true, indicaciones: "Más corta" })).toMatchObject({ lanzada: true });
    let [nueva, anterior] = await versiones();
    expect(nueva.basadaEn).toBe(enRevision.id);
    expect(anterior).toMatchObject({ estado: "rechazada", comentarioRevision: "Más corta", revisadaPor: usuarioId });

    await db.delete(ideaciones).where(eq(ideaciones.proyectoId, proyectoId));
    await conIdea("aprobada");
    await usar("idear", { rehacer: true, indicaciones: "Más corta" });
    [nueva, anterior] = await versiones();
    expect([nueva.estado, anterior.estado]).toEqual(["pendiente", "aprobada"]);
  });

  it("espera a que confirmen el alcance, salvo que la persona decida seguir", async () => {
    await db.insert(cambiosAlcance).values({
      proyectoId, origen: "claude", motivo: "Sale Balboa", fuente: "Correo", revisionBase: 0, diferencia: { entran: [], salen: [], cambian: [], municipios: null },
    });
    expect(await usar("idear")).toMatchObject({ error: expect.stringContaining("alcance por confirmar") });
    expect(await usar("idear", { sinEsperarAlcance: true })).toMatchObject({ lanzada: true });
  });

  it("dice por qué no se puede fuera de Ideación", async () => {
    await crearProyecto({ nombre: "Ya formulado", estado: "en_formulacion" });
    expect(await usar("idear", { proyecto: "Ya formulado" })).toMatchObject({ error: "Solo se idea un proyecto en ideación" });
    expect(enviar).not.toHaveBeenCalled();
  });
});

describe("responderPreguntasIdea", () => {
  const preguntas: PreguntaIdea[] = ["¿Qué sedes?", "¿Qué fase?"].map((pregunta, i) => ({
    id: `p${i + 1}`, pregunta, porQue: "Cambia el costo.", opciones: [{ id: "a", texto: "Primera" }, { id: "b", texto: "Segunda" }],
  }));

  it("registra lo que contestó la persona y despierta a Hugo", async () => {
    await db.insert(ideaciones).values({ proyectoId, estado: "esperando_respuestas", preguntas });
    expect(await usar("responderPreguntasIdea", { respuestas: [{ pregunta: "p1", opcion: "b" }, { pregunta: "p2", otra: "Factibilidad" }], nota: "Sin Pereira" })).toMatchObject({ registradas: true });
    const [idea] = await versiones();
    expect(idea.estado).toBe("ideando");
    expect(idea.respuestas.map((r) => r.respuesta)).toEqual(["Segunda", "Factibilidad", "Sin Pereira"]);
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["falta una", [{ pregunta: "p1", opcion: "a" }]],
    ["una opción que no existe", [{ pregunta: "p1", opcion: "z" }, { pregunta: "p2", opcion: "a" }]],
    ["una pregunta repetida", [{ pregunta: "p1", opcion: "a" }, { pregunta: "p1", opcion: "b" }]],
    ["una respuesta vacía", [{ pregunta: "p1", opcion: "a" }, { pregunta: "p2" }]],
  ])("no registra nada con %s", async (_, respuestas) => {
    await db.insert(ideaciones).values({ proyectoId, estado: "esperando_respuestas", preguntas });
    expect(await usar("responderPreguntasIdea", { respuestas })).toMatchObject({ error: expect.any(String), preguntas });
    expect((await versiones())[0].estado).toBe("esperando_respuestas");
    expect(enviar).not.toHaveBeenCalled();
  });

  it("lo dice si Hugo no preguntó nada", async () => {
    expect(await usar("responderPreguntasIdea", { respuestas: [{ pregunta: "p1", opcion: "a" }] })).toHaveProperty("error");
  });
});
