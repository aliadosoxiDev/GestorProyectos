import { expect, it, vi } from "vitest";
import { db } from "@/db";
import { conversaciones, ideaciones, mensajesChat, mensajesFase, mensajesHilo } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { asegurarHiloPrincipal } from "./asegurar-hilo-principal";
import { buscarHilos } from "./buscar-hilos";
import { guardarMemoria } from "./guardar-memoria";
import { leerMemoria } from "./leer-memoria";
import { marcarFalloMemoria } from "./marcar-fallo-memoria";
import { obtenerHiloDeMensaje } from "./obtener-hilo-de-mensaje";
import { obtenerTurno } from "./obtener-turno";
import { MAX_RESUMEN } from "../schemas";
import { resumirTurno } from "../server/resumir-turno";

const generar = vi.hoisted(() => vi.fn());
vi.mock("ai", () => ({ generateText: generar, Output: { object: (o: unknown) => o } }));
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
  // Palabras sueltas: en otro orden, sin tildes ni plurales, y primero lo que más coincide.
  const sueltas = await buscarHilos(proyectoId, actual.id, "rurales sectores");
  expect(sueltas.map((r) => r.mensaje)).toEqual(["Sector RURAL"]);
  expect((await buscarHilos(proyectoId, actual.id, "rural acordamos")).map((r) => r.mensaje)).toEqual(["Acordamos 50% rural"]);
  expect(await buscarHilos(proyectoId, actual.id, "ural")).toHaveLength(2);
  expect(await buscarHilos(proyectoId, actual.id, "puente vehicular")).toEqual([]);
  expect(await obtenerTurno(otro.id, idea.id, pregunta.id)).toBeNull();
  generar.mockResolvedValueOnce({ output: { cambios: [{ cita: "Acordamos 50% rural", accion: "agregar", linea: 0, texto: "Meta rural del 50%" }] } });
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
  const detalle = "x".repeat(MAX_RESUMEN - 20);
  await guardarMemoria({ ...(await leerMemoria(proyectoId)), resumen: `Meta 50\n${detalle}` });
  const turno = { output: { cambios: [{ cita: "Son sedes, no puntos", accion: "agregar", linea: 1, texto: "El equipo aclaró que son sedes" }] } };

  // Si no logra acortarlo, falla sin tocar lo guardado.
  generar.mockReset();
  generar.mockResolvedValueOnce(turno).mockResolvedValue({ output: { abreviar: [], quitar: [] } });
  await expect(resumirTurno(proyectoId, hilo.id, pregunta)).rejects.toThrow("sigue sin caber");
  expect((await leerMemoria(proyectoId)).resumen).toBe(`Meta 50\n${detalle}`);

  // Quita líneas solo desde el segundo intento.
  generar.mockReset();
  generar.mockResolvedValueOnce(turno).mockResolvedValue({ output: { abreviar: [], quitar: [3] } });
  await resumirTurno(proyectoId, hilo.id, pregunta);
  expect(generar).toHaveBeenCalledTimes(3);
  expect((await leerMemoria(proyectoId)).resumen).toBe("Meta 50\nEl equipo aclaró que son sedes");
});

it("suma el turno sobre la edición que el equipo guardó mientras se resumía", async () => {
  const creadoPor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto();
  const hilo = await asegurarHiloPrincipal({ proyectoId, creadoPor, fase: "formulacion" });
  const pregunta = crypto.randomUUID();
  await db.insert(mensajesFase).values({ id: pregunta, hiloId: hilo.id, de: "equipo", texto: "Son sedes, no puntos", autor: creadoPor });
  await db.insert(mensajesFase).values({ id: crypto.randomUUID(), hiloId: hilo.id, de: "hugo", texto: "Corregido", respondeA: pregunta });
  await guardarMemoria({ ...(await leerMemoria(proyectoId)), resumen: "Meta 50" });
  let ediciones = 0;
  const editarEntretanto = (veces: number) => async () => {
    if (ediciones < veces) await guardarMemoria({ ...(await leerMemoria(proyectoId)), resumen: `Meta ${60 + ediciones++}` });
    return { output: { cambios: [{ cita: "Son sedes, no puntos", accion: "agregar", linea: 1, texto: "Son sedes" }] } };
  };

  // Si alguien guarda en todos los intentos, falla para que se reintente y se avise.
  generar.mockReset();
  generar.mockImplementation(editarEntretanto(3));
  await expect(resumirTurno(proyectoId, hilo.id, pregunta)).rejects.toThrow("cambió en cada intento");
  expect((await leerMemoria(proyectoId)).resumen).toBe("Meta 62");

  ediciones = 0;
  generar.mockReset();
  generar.mockImplementation(editarEntretanto(1));
  await resumirTurno(proyectoId, hilo.id, pregunta);
  expect(generar).toHaveBeenCalledTimes(2);
  expect((await leerMemoria(proyectoId)).resumen).toBe("Meta 60\nSon sedes");
});

it("al deshacer un cambio de Hugo lo anota sin borrar nada ni llamar al modelo", async () => {
  const creadoPor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto();
  const hilo = await asegurarHiloPrincipal({ proyectoId, creadoPor, fase: "formulacion" });
  const [pregunta, respuesta] = [crypto.randomUUID(), crypto.randomUUID()];
  await db.insert(mensajesFase).values({ id: pregunta, hiloId: hilo.id, de: "equipo", texto: "Acorta el nombre", autor: creadoPor });
  await db.insert(mensajesFase).values({ id: respuesta, hiloId: hilo.id, de: "hugo", texto: "Lo acorté", respondeA: pregunta });
  expect(await obtenerHiloDeMensaje(respuesta)).toBe(hilo.id);
  expect(await obtenerTurno(proyectoId, hilo.id, pregunta)).toMatchObject({ alDeshacer: false });

  await guardarMemoria({ ...(await leerMemoria(proyectoId)), resumen: "Meta 50\nNombre acortado" });
  generar.mockReset();
  await resumirTurno(proyectoId, hilo.id, respuesta);
  expect(generar).not.toHaveBeenCalled();
  expect((await leerMemoria(proyectoId)).resumen).toMatch(/^Meta 50\nNombre acortado\n.+ \| El equipo deshizo lo que Hugo cambió por el pedido «Acorta el nombre»/);
});

it("conserva el aviso de un turno perdido hasta que el equipo guarda", async () => {
  const { id } = await crearProyecto();
  await marcarFalloMemoria(id);
  const fallida = await leerMemoria(id);
  expect(fallida.falloEn).toBeInstanceOf(Date);
  await marcarFalloMemoria(id);
  expect(await leerMemoria(id)).toMatchObject({ revision: fallida.revision });
  await guardarMemoria({ ...fallida, resumen: "Otro turno" });
  expect((await leerMemoria(id)).falloEn).not.toBeNull();
  await guardarMemoria(await leerMemoria(id), { descartarFallo: true });
  expect(await leerMemoria(id)).toMatchObject({ resumen: "Otro turno", falloEn: null });
});

it("marca el turno que dejó una tarjeta sin confirmar para que no se anote como decidido", async () => {
  const creadoPor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto();
  const hilo = await asegurarHiloPrincipal({ proyectoId, creadoPor, fase: "ideacion" });
  const turno = async (accion?: object) => {
    const pregunta = crypto.randomUUID();
    await db.insert(mensajesFase).values({ id: pregunta, hiloId: hilo.id, de: "equipo", texto: "Solo para Salento", autor: creadoPor });
    await db.insert(mensajesFase).values({ id: crypto.randomUUID(), hiloId: hilo.id, de: "hugo", texto: "Queda la tarjeta", respondeA: pregunta, datos: accion ? { accion } as never : {} });
    return obtenerTurno(proyectoId, hilo.id, pregunta);
  };
  const base = { tipo: "idear", indicaciones: null, lanzada: null };
  expect(await turno({ ...base, confirmacion: null })).toMatchObject({ tarjetaSinConfirmar: "idear" });
  expect(await turno({ ...base, confirmacion: { por: creadoPor, en: new Date().toISOString() } })).not.toHaveProperty("tarjetaSinConfirmar");
  expect(await turno()).not.toHaveProperty("tarjetaSinConfirmar");
});
