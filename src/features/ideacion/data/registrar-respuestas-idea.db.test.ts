import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { crearIdeacion } from "./crear-ideacion";
import { registrarRespuestasIdea } from "./registrar-respuestas-idea";

const heredada = { pregunta: "¿Qué problema atiende?", respuesta: "La deserción escolar" };
const nueva = { pregunta: "¿Qué modalidad?", respuesta: "Obras por Impuestos ordinaria" };

async function preparar(estado: (typeof ideaciones.$inferSelect)["estado"]) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null, respuestas: [heredada] });
  await db.update(ideaciones).set({ estado }).where(eq(ideaciones.id, ideacion.id));
  return ideacion.id;
}

describe("registrarRespuestasIdea contra Postgres", () => {
  it("suma las respuestas a las heredadas y devuelve la ideación al ideador", async () => {
    const ideacionId = await preparar("esperando_respuestas");

    expect(await registrarRespuestasIdea({ ideacionId, respuestas: [nueva] })).toBe(true);

    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, ideacionId));
    expect(fila).toMatchObject({ estado: "ideando", respuestas: [heredada, nueva] });
  });

  it("cuenta solo la primera respuesta", async () => {
    const ideacionId = await preparar("esperando_respuestas");
    await registrarRespuestasIdea({ ideacionId, respuestas: [nueva] });

    expect(await registrarRespuestasIdea({ ideacionId, respuestas: [nueva] })).toBe(false);

    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, ideacionId));
    expect(fila.respuestas).toHaveLength(2);
  });

  it("no responde una ideación que no está esperando respuestas", async () => {
    const ideacionId = await preparar("ideando");
    expect(await registrarRespuestasIdea({ ideacionId, respuestas: [nueva] })).toBe(false);
  });
});
