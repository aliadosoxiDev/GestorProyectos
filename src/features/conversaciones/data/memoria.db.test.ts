import { expect, it, vi } from "vitest";
import { db } from "@/db";
import { conversaciones, ideaciones, mensajesChat, mensajesFase, mensajesHilo } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { asegurarHiloPrincipal } from "./asegurar-hilo-principal";
import { buscarHilos } from "./buscar-hilos";
import { guardarMemoria } from "./guardar-memoria";
import { leerMemoria } from "./leer-memoria";
import { obtenerTurno } from "./obtener-turno";
import { MAX_RESUMEN } from "../schemas";
import { resumirTurno } from "../server/resumir-turno";

const generar = vi.hoisted(() => vi.fn());
vi.mock("ai", () => ({ generateText: generar }));
vi.mock("@/lib/ai/models", () => ({ modelo: async () => "lector" }));

it("conserva las instrucciones y protege las correcciones simultáneas", async () => {
  const { id } = await crearProyecto();
  const vacia = await leerMemoria(id);
  const primera = await guardarMemoria({ ...vacia, instrucciones: "Usa COP" });
  expect(primera?.revision).toBe(1);
  expect(await guardarMemoria(vacia)).toBeNull();
  const anterior = await leerMemoria(id);
  await guardarMemoria({ ...anterior, resumen: "Corregido" });
  expect(await guardarMemoria({ ...anterior, resumen: "Obsoleto" })).toBeNull();
  expect(await leerMemoria(id)).toMatchObject({ instrucciones: "Usa COP", resumen: "Corregido", revision: 2 });
});

it("busca entre fases sin mezclar el hilo actual, proyectos ajenos ni consultas privadas", async () => {
  const creadoPor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto();
  const otro = await crearProyecto();
  const idea = await asegurarHiloPrincipal({ proyectoId, creadoPor, fase: "ideacion" });
  const fase = await asegurarHiloPrincipal({ proyectoId, creadoPor, fase: "estructuracion" });
  const actual = await asegurarHiloPrincipal({ proyectoId, creadoPor, fase: "formulacion" });
  const ajeno = await asegurarHiloPrincipal({ proyectoId: otro.id, creadoPor, fase: "formulacion" });
  const [version] = await db.insert(ideaciones).values({ proyectoId, iniciadaPor: creadoPor }).returning();
  const [pregunta] = await db.insert(mensajesHilo).values({
    id: crypto.randomUUID(), hiloId: idea.id, ideacionId: version.id, de: "equipo", texto: "Acordamos 50% rural", autor: creadoPor,
  }).returning();
  await db.insert(mensajesHilo).values({
    id: crypto.randomUUID(), hiloId: idea.id, ideacionId: version.id, de: "hugo", texto: "Entendido", respondeA: pregunta.id,
  });
  for (const hilo of [fase, actual, ajeno]) {
    await db.insert(mensajesFase).values({ id: crypto.randomUUID(), hiloId: hilo.id, de: "equipo", texto: "Sector RURAL", autor: creadoPor });
  }
  const conversacionId = crypto.randomUUID();
  await db.insert(conversaciones).values({ id: conversacionId, usuarioId: creadoPor, proyectoId });
  await db.insert(mensajesChat).values({ id: crypto.randomUUID(), conversacionId, rol: "user", partes: [{ type: "text", text: "Rural privado" }] });
  const resultados = await buscarHilos(proyectoId, actual.id, "rural");
  expect(resultados.map((r) => r.fase).sort()).toEqual(["estructuracion", "ideacion"]);
  expect(await buscarHilos(proyectoId, actual.id, "0%")).toHaveLength(1);
  expect(await obtenerTurno(otro.id, idea.id, pregunta.id)).toBeNull();
  generar.mockResolvedValueOnce({ text: "Meta rural del 50%", finishReason: "stop" });
  await resumirTurno(proyectoId, idea.id, pregunta.id);
  expect(JSON.parse(generar.mock.calls[0][0].prompt).turno).toMatchObject({ equipo: pregunta.texto, hugo: "Entendido" });
  expect((await leerMemoria(proyectoId)).resumen).toBe("Meta rural del 50%");
  expect((await leerMemoria(otro.id)).resumen).toBe("");
});

it("acorta el resumen que no cabe en vez de perder el turno", async () => {
  const creadoPor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto();
  const hilo = await asegurarHiloPrincipal({ proyectoId, creadoPor, fase: "formulacion" });
  const pregunta = crypto.randomUUID();
  await db.insert(mensajesFase).values({ id: pregunta, hiloId: hilo.id, de: "equipo", texto: "Son sedes, no puntos", autor: creadoPor });
  await db.insert(mensajesFase).values({ id: crypto.randomUUID(), hiloId: hilo.id, de: "hugo", texto: "Corregido", respondeA: pregunta });
  const largo = "x".repeat(MAX_RESUMEN + 1);

  generar.mockReset();
  generar.mockResolvedValueOnce({ text: largo, finishReason: "stop" }).mockResolvedValueOnce({ text: "Son sedes", finishReason: "stop" });
  await resumirTurno(proyectoId, hilo.id, pregunta);
  expect(JSON.parse(generar.mock.calls[1][0].prompt)).toEqual({ caracteresActuales: largo.length, resumen: largo });
  expect((await leerMemoria(proyectoId)).resumen).toBe("Son sedes");

  // Si no logra acortarlo, falla sin tocar lo guardado.
  generar.mockResolvedValue({ text: largo, finishReason: "stop" });
  await expect(resumirTurno(proyectoId, hilo.id, pregunta)).rejects.toThrow("sigue sin caber");
  expect((await leerMemoria(proyectoId)).resumen).toBe("Son sedes");
});
