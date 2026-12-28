import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { db } from "@/db";
import { hilos, mensajesFase } from "@/db/schema";
import { listarMensajesHiloFase } from "@/features/agentes/data/listar-mensajes-hilo-fase";
import { esperaRespuesta } from "@/features/agentes/mensajes";
import { buscarHilos } from "@/features/conversaciones/data/buscar-hilos";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { guardarNota } from "./guardar-nota";

async function preparar() {
  const usuarioId = await crearUsuario();
  const { id: proyectoId } = await crearProyecto({ estado: "en_formulacion" });
  return { proyectoId, usuarioId, fase: "formulacion" as const, ideacionId: null, chat: "Claude: Sedes", equipo: "Guardé una nota desde Claude: Sedes", hugo: "Son veintidós sedes con mobiliario." };
}

describe("guardarNota contra Postgres", () => {
  it("abre un chat a nombre de la persona, que nadie queda esperando y que Hugo encuentra", async () => {
    const nota = await preparar();
    expect(await guardarNota(nota)).toBe("guardada");

    const [hilo] = await db.select().from(hilos).where(eq(hilos.proyectoId, nota.proyectoId));
    expect(hilo).toMatchObject({ titulo: nota.chat, principal: false, creadoPor: nota.usuarioId });
    // El chat se puede seguir: sus acciones validan el id con z.uuid().
    expect(z.uuid().safeParse(hilo.id).success).toBe(true);

    const mensajes = await listarMensajesHiloFase(hilo.id);
    expect(mensajes.map((m) => [m.de, m.autor, m.etapa])).toEqual([["equipo", nota.usuarioId, "formulacion"], ["hugo", null, "formulacion"]]);
    expect(esperaRespuesta(mensajes.at(-1))).toBe(false);

    const hallados = await buscarHilos(nota.proyectoId, crypto.randomUUID(), "sedes con mobiliario");
    expect(hallados.map((h) => h.hiloId)).toContain(hilo.id);
  });

  it("no repite la misma nota, pero sí guarda otra distinta", async () => {
    const nota = await preparar();
    const [a, b] = await Promise.all([guardarNota(nota), guardarNota(nota)]);
    expect([a, b].sort()).toEqual(["guardada", "ya_estaba"]);
    expect(await guardarNota({ ...nota, hugo: "Son veinte." })).toBe("guardada");

    const filas = await db.select({ id: mensajesFase.id }).from(mensajesFase).innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId)).where(eq(hilos.proyectoId, nota.proyectoId)).orderBy(asc(mensajesFase.createdAt));
    expect(filas).toHaveLength(4);
  });
});
