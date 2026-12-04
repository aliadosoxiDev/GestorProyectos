import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { evaluaciones, mensajesChat } from "@/db/schema";
import { crearEvaluacion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { asegurarConversacion } from "./asegurar-conversacion";
import { eliminarConversacion } from "./eliminar-conversacion";
import { guardarMensaje } from "./guardar-mensaje";
import { listarConversaciones } from "./listar-conversaciones";
import { obtenerCartera } from "./obtener-cartera";
import { obtenerConversacion } from "./obtener-conversacion";
import { obtenerDetalleCartera } from "./obtener-detalle-cartera";
import { obtenerConversacionReciente } from "./obtener-conversacion-reciente";

async function conversacion(proyectoId: string | null, usuarioId: string, titulo: string) {
  const id = randomUUID();
  await asegurarConversacion({ id, proyectoId, usuarioId, titulo });
  await guardarMensaje(id, { id: randomUUID(), role: "user", parts: [{ type: "text", text: titulo }] });
  return id;
}

describe("historial del chat contra Postgres", () => {
  it("lista solo las conversaciones propias del proyecto, la más reciente primero", async () => {
    const usuarioId = await crearUsuario();
    const otra = await crearUsuario();
    const [proyecto, otroProyecto] = [await crearProyecto(), await crearProyecto()];

    const vieja = await conversacion(proyecto.id, usuarioId, "Vieja");
    const nueva = await conversacion(proyecto.id, usuarioId, "Nueva");
    await conversacion(proyecto.id, otra, "De otra persona");
    await conversacion(otroProyecto.id, usuarioId, "De otro proyecto");

    const lista = await listarConversaciones(proyecto.id, usuarioId);
    expect(lista.map((c) => c.id)).toEqual([nueva, vieja]);
  });

  it("abre una conversación propia con sus mensajes y no la de otro", async () => {
    const usuarioId = await crearUsuario();
    const otra = await crearUsuario();
    const proyecto = await crearProyecto();
    const id = await conversacion(proyecto.id, usuarioId, "¿Qué falta?");

    const abierta = await obtenerConversacion(id, proyecto.id, usuarioId);
    expect(abierta?.mensajes.map((m) => m.parts)).toEqual([[{ type: "text", text: "¿Qué falta?" }]]);

    expect(await obtenerConversacion(id, proyecto.id, otra)).toBeNull();
    expect(await obtenerConversacion(id, (await crearProyecto()).id, usuarioId)).toBeNull();
  });

  it("borra la conversación propia con sus mensajes y no deja borrar la de otro", async () => {
    const usuarioId = await crearUsuario();
    const otra = await crearUsuario();
    const proyecto = await crearProyecto();
    const id = await conversacion(proyecto.id, usuarioId, "Para borrar");

    expect(await eliminarConversacion(id, otra)).toBe(false);
    expect(await eliminarConversacion(id, usuarioId)).toBe(true);

    expect(await listarConversaciones(proyecto.id, usuarioId)).toEqual([]);
    expect(await db.select().from(mensajesChat).where(eq(mensajesChat.conversacionId, id))).toEqual([]);
  });

  it("separa las conversaciones de cartera de las de los proyectos", async () => {
    const usuarioId = await crearUsuario();
    const proyecto = await crearProyecto();
    const deProyecto = await conversacion(proyecto.id, usuarioId, "Del proyecto");
    const deCartera = await conversacion(null, usuarioId, "De la cartera");

    expect((await listarConversaciones(null, usuarioId)).map((c) => c.id)).toEqual([deCartera]);
    expect((await listarConversaciones(proyecto.id, usuarioId)).map((c) => c.id)).toEqual([deProyecto]);
    expect((await obtenerConversacionReciente(null, usuarioId))?.id).toBe(deCartera);
    expect(await obtenerConversacion(deProyecto, null, usuarioId)).toBeNull();
    expect(await obtenerConversacion(deCartera, proyecto.id, usuarioId)).toBeNull();
  });

  it("no deja reusar como de cartera una conversación de un proyecto", async () => {
    const usuarioId = await crearUsuario();
    const proyecto = await crearProyecto();
    const id = await conversacion(proyecto.id, usuarioId, "Del proyecto");

    expect(await asegurarConversacion({ id, proyectoId: null, usuarioId, titulo: "Otra" })).toBe(false);
  });

  it("la cartera trae los proyectos con sus documentos y solo la evaluación vigente", async () => {
    const proyecto = await crearProyecto();
    const cartera = await obtenerCartera();
    const fila = cartera.find((p) => p.id === proyecto.id);

    expect(fila).toMatchObject({ nombre: proyecto.nombre, documentos: [], evaluaciones: [] });
  });

  it("el detalle de un proyecto trae la misma evaluación vigente que el resumen", async () => {
    const proyecto = await crearProyecto();
    const evaluacion = async (estado: "aprobada" | "rechazada" | "en_curso", createdAt: Date) => {
      const { id } = await crearEvaluacion(proyecto.id);
      await db.update(evaluaciones).set({ estado, createdAt }).where(eq(evaluaciones.id, id));
      return id;
    };
    // La aprobada es la vigente aunque haya una rechazada y otra en curso más recientes.
    await evaluacion("aprobada", new Date("2026-12-01T00:00:00Z"));
    await evaluacion("rechazada", new Date("2026-12-02T00:00:00Z"));
    await evaluacion("en_curso", new Date("2026-12-03T00:00:00Z"));

    const resumen = (await obtenerCartera()).find((p) => p.id === proyecto.id);
    const detalle = await obtenerDetalleCartera(proyecto.id);

    expect(resumen?.evaluaciones.map((e) => e.estado)).toEqual(["aprobada"]);
    expect(detalle?.evaluaciones.map((e) => e.estado)).toEqual(["aprobada"]);
    expect(detalle?.evaluaciones[0]?.createdAt).toEqual(resumen?.evaluaciones[0]?.createdAt);
  });
});
