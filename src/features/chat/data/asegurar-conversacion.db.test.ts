import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { conversaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { asegurarConversacion } from "./asegurar-conversacion";

describe("asegurarConversacion contra Postgres", () => {
  it("crea la conversación la primera vez y la reconoce después", async () => {
    const usuarioId = await crearUsuario();
    const proyecto = await crearProyecto();
    const datos = { id: randomUUID(), proyectoId: proyecto.id, usuarioId, titulo: "¿Qué falta?" };

    expect(await asegurarConversacion(datos)).toBe(true);
    expect(await asegurarConversacion({ ...datos, titulo: "Otra pregunta" })).toBe(true);

    const filas = await db.select().from(conversaciones).where(eq(conversaciones.id, datos.id));
    expect(filas.map((f) => f.titulo)).toEqual(["¿Qué falta?"]);
  });

  it("no deja usar el id de la conversación de otra persona ni la toma", async () => {
    const duena = await crearUsuario();
    const otra = await crearUsuario();
    const proyecto = await crearProyecto();
    const id = randomUUID();
    await asegurarConversacion({ id, proyectoId: proyecto.id, usuarioId: duena, titulo: "Mía" });

    expect(await asegurarConversacion({ id, proyectoId: proyecto.id, usuarioId: otra, titulo: "Ajena" })).toBe(false);

    const [fila] = await db.select().from(conversaciones).where(eq(conversaciones.id, id));
    expect(fila).toMatchObject({ usuarioId: duena, titulo: "Mía" });
  });

  it("no deja usar la conversación con otro proyecto", async () => {
    const usuarioId = await crearUsuario();
    const [uno, otro] = [await crearProyecto(), await crearProyecto()];
    const id = randomUUID();
    await asegurarConversacion({ id, proyectoId: uno.id, usuarioId, titulo: "Del primero" });

    expect(await asegurarConversacion({ id, proyectoId: otro.id, usuarioId, titulo: "Del segundo" })).toBe(false);
  });

  it("dos turnos simultáneos de una conversación nueva crean una sola fila", async () => {
    const usuarioId = await crearUsuario();
    const proyecto = await crearProyecto();
    const datos = { id: randomUUID(), proyectoId: proyecto.id, usuarioId, titulo: "Primera" };

    expect(await Promise.all([asegurarConversacion(datos), asegurarConversacion(datos)])).toEqual([true, true]);

    expect(await db.select().from(conversaciones).where(eq(conversaciones.id, datos.id))).toHaveLength(1);
  });
});
