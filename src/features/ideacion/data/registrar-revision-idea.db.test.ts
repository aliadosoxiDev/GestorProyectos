import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { crearIdeacion } from "./crear-ideacion";
import { registrarRevisionIdea } from "./registrar-revision-idea";

async function preparar(estado: (typeof ideaciones.$inferSelect)["estado"]) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null, respuestas: [] });
  await db.update(ideaciones).set({ estado }).where(eq(ideaciones.id, ideacion.id));
  return { usuario, ideacionId: ideacion.id };
}

describe("registrarRevisionIdea contra Postgres", () => {
  it("aprueba una idea que espera revisión y guarda quién y cuándo", async () => {
    const { usuario, ideacionId } = await preparar("esperando_revision");

    expect(await registrarRevisionIdea({ ideacionId, aprobada: true, comentario: "Bien", revisorId: usuario })).toBe(true);

    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, ideacionId));
    expect(fila).toMatchObject({ estado: "aprobada", revisadaPor: usuario, comentarioRevision: "Bien" });
    expect(fila.revisadaEn).toBeInstanceOf(Date);
  });

  it("no cambia una idea que ya se revisó: cuenta la primera decisión", async () => {
    const { usuario, ideacionId } = await preparar("esperando_revision");
    await registrarRevisionIdea({ ideacionId, aprobada: false, comentario: "Enfócate en lo rural", revisorId: usuario });

    expect(await registrarRevisionIdea({ ideacionId, aprobada: true, comentario: null, revisorId: usuario })).toBe(false);

    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, ideacionId));
    expect(fila).toMatchObject({ estado: "rechazada", comentarioRevision: "Enfócate en lo rural" });
  });

  it("no revisa una idea que los agentes siguen armando", async () => {
    const { usuario, ideacionId } = await preparar("validando");
    expect(await registrarRevisionIdea({ ideacionId, aprobada: true, comentario: null, revisorId: usuario })).toBe(false);
  });
});
