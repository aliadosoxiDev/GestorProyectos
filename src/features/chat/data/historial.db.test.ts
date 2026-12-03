import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { mensajesChat } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { asegurarConversacion } from "./asegurar-conversacion";
import { eliminarConversacion } from "./eliminar-conversacion";
import { guardarMensaje } from "./guardar-mensaje";
import { listarConversaciones } from "./listar-conversaciones";
import { obtenerConversacion } from "./obtener-conversacion";

async function conversacion(proyectoId: string, usuarioId: string, titulo: string) {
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
});
