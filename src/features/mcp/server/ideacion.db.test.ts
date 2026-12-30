import { desc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { cambiosAlcance, hilos, ideaciones, proyectos, type PerfilIdea, type PreguntaIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";

const enviar = vi.hoisted(() => vi.fn());
vi.mock("@/inngest/client", async () => {
  const { Inngest } = await import("inngest");
  return { inngest: Object.assign(new Inngest({ id: "prueba" }), { send: enviar }) };
});

const validarPerfil = vi.hoisted(() => vi.fn());
vi.mock("@/features/ideacion/server/agente-validador", async (original) => ({ ...(await original<object>()), validarPerfil }));

import { validarIdeaEntregadaFn } from "@/inngest/functions/validar-idea-entregada";
import { herramientasMcp } from "./herramientas";

const validarEntregada = (data: object) =>
  (validarIdeaEntregadaFn as unknown as { fn: (ctx: object) => Promise<unknown> }).fn({ event: { data }, step: { run: (_: string, trabajo: () => unknown) => trabajo() } });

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

describe("entregarIdea", () => {
  const url = "https://www.dane.gov.co/matricula";
  const perfil: PerfilIdea = {
    ...perfilBase,
    alternativa: { ...perfilBase.alternativa, descripcion: "Reparación de las sedes, que atienden a 58.000 estudiantes [1]" },
    // Lo que ya trae la ficha de `crearProyecto`.
    clasificacion: { ...perfilBase.clasificacion, modalidad: "oxi_reconstruccion", fase: "factibilidad" },
    alineacion: [{ instrumento: "Plan de desarrollo", como: "Infraestructura educativa" }],
    soportes: [{ documento: "Certificación por sede", expide: "Alcaldía", motivo: "Acredita la afectación" }],
    vacios: ["Población beneficiaria, la entrega la Secretaría de Educación"],
    fuentes: [{ titulo: "DANE", url, documento: null, aporta: "Matrícula" }],
  };
  const investigacion = [{ dato: "58.000 estudiantes", url, titulo: "DANE" }];
  const entrega = { perfil, investigacion };

  it("la recibe a nombre de la persona y la deja en manos del validador", async () => {
    const decisiones = [{ pregunta: "¿Qué sedes?", respuesta: "Solo las rurales" }];
    const cuentas = [{ herramienta: "calcular", entrada: { expresiones: [{ etiqueta: "total", expresion: "1200 + 300" }] } }];
    expect(await usar("entregarIdea", { ...entrega, decisiones, cuentas })).toMatchObject({ recibida: true });
    const [idea] = await versiones();
    expect(idea).toMatchObject({ estado: "validando", iniciadaPor: usuarioId, modelo: "claude-conector", respuestas: decisiones, validacion: null });
    expect(idea.investigacion).toContain("58.000 estudiantes");
    expect(idea.calculos[0].cifras).toContain("1500");
    expect(idea.traza).toMatchObject([{ tipo: "investigacion", paginas: [{ url }] }, { tipo: "propuesta", enClaude: true }]);
    expect(enviar).toHaveBeenCalledWith(expect.objectContaining({ name: "ideacion/entregada", data: { ideacionId: idea.id, proyectoId } }));
    // Mientras se valida no cuenta como propuesta.
    expect(await usar("leerIdea")).toContain("todavía no tiene una idea propuesta");
    expect(await usar("entregarIdea", entrega)).toHaveProperty("error");
  });

  it.each([
    ["un campo sin contenido", { perfil: { ...perfil, problema: "null" } }, "problema central"],
    ["una página que no leyó", { investigacion: [] }, url],
    ["una cuenta mal escrita", { cuentas: [{ herramienta: "calcular", entrada: {} }] }, "La cuenta 1"],
  ])("devuelve el error y no guarda nada con %s, aunque acepte los avisos", async (_, cambio, dice) => {
    const r = await usar("entregarIdea", { ...entrega, ...cambio, aceptarAvisos: true });
    expect(r).toMatchObject({ recibida: false });
    expect(JSON.stringify((r as { errores: string[] }).errores)).toContain(dice);
    expect(await versiones()).toHaveLength(0);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("respeta lo que el equipo ya eligió en la ficha", async () => {
    await db.update(proyectos).set({ modalidad: "oxi_tradicional" }).where(eq(proyectos.id, proyectoId));
    expect(JSON.stringify(await usar("entregarIdea", entrega))).toContain("El equipo ya eligió la modalidad");
    expect(await versiones()).toHaveLength(0);
  });

  it("un aviso frena la entrega hasta que la persona lo acepta", async () => {
    const conAviso = { ...entrega, perfil: { ...perfil, soportes: [] } };
    expect(await usar("entregarIdea", conAviso)).toMatchObject({ recibida: false, avisos: [expect.stringContaining("soportes")] });
    expect(await usar("entregarIdea", { ...conAviso, aceptarAvisos: true })).toMatchObject({ recibida: true });
  });

  it("otra versión pide permiso, parte de la anterior y conserva sus páginas", async () => {
    await usar("entregarIdea", entrega);
    await db.update(ideaciones).set({ estado: "esperando_revision" }).where(eq(ideaciones.proyectoId, proyectoId));
    expect(await usar("entregarIdea", { perfil })).toHaveProperty("error");
    expect(await usar("entregarIdea", { perfil, rehacer: true, queCambia: "Más corta" })).toMatchObject({ recibida: true });
    const [nueva, anterior] = await versiones();
    expect(anterior).toMatchObject({ estado: "rechazada", comentarioRevision: "Más corta" });
    expect(nueva).toMatchObject({ basadaEn: anterior.id, indicaciones: "Idea escrita en Claude. Más corta" });
    expect(nueva.traza[0]).toMatchObject({ tipo: "investigacion", paginas: [{ url }], reutilizada: true });
  });

  it("el dictamen la deja esperando la revisión del equipo", async () => {
    await usar("entregarIdea", entrega);
    const [{ id: ideacionId }] = await versiones();
    validarPerfil.mockResolvedValue({ validacion: { pasa: true, resumen: "Lista.", observaciones: [] }, usage: { entrada: 5, salida: 1, cacheLectura: 0, cacheEscritura: 0 } });
    await validarEntregada({ ideacionId, proyectoId });
    expect(validarPerfil).toHaveBeenCalledWith(expect.objectContaining({ perfil: expect.objectContaining({ problema: perfil.problema }), investigacion: expect.objectContaining({ fuentes: [{ url, titulo: "DANE" }] }) }));
    const [idea] = await versiones();
    expect(idea).toMatchObject({ estado: "esperando_revision", modelo: "claude-conector", tokensEntrada: 5, validacion: { pasa: true } });
    expect(await usar("leerIdea")).toContain("en revisión, todavía sin aprobar");
  });
});

it("la guía trae las reglas, la ficha y cómo se entrega, sin tocar nada", async () => {
  const guia = JSON.stringify(await usar("leerGuiaIdea"));
  for (const parte of ["CÓMO SE HACE DESDE CLAUDE", "FICHA DEL PROYECTO", "MUNICIPIOS ZOMAC Y PDET", "VALORES DE LA CLASIFICACIÓN"]) expect(guia).toContain(parte);
  expect(await versiones()).toHaveLength(0);
});
