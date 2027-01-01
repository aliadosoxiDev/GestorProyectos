import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { evaluaciones, proyectos } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { crearEvaluacion } from "./crear-evaluacion";
import { registrarRevision } from "./registrar-revision";

async function preparar(estado: (typeof evaluaciones.$inferSelect)["estado"]) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "en_evaluacion" });
  const evaluacion = (await crearEvaluacion({ proyectoId: proyecto.id, iniciadaPor: usuario }))!;
  await db.update(evaluaciones).set({ estado }).where(eq(evaluaciones.id, evaluacion.id));
  return { usuario, proyectoId: proyecto.id, evaluacionId: evaluacion.id };
}

describe("registrarRevision contra Postgres", () => {
  it("aprueba una evaluación en espera y mueve el proyecto a formulación", async () => {
    const { usuario, proyectoId, evaluacionId } = await preparar("esperando_revision");

    expect(await registrarRevision({ evaluacionId, proyectoId, aprobada: true, comentario: "Lista", revisorId: usuario })).toBe(true);

    const [ev] = await db.select().from(evaluaciones).where(eq(evaluaciones.id, evaluacionId));
    const [pr] = await db.select().from(proyectos).where(eq(proyectos.id, proyectoId));
    expect(ev).toMatchObject({ estado: "aprobada", revisadaPor: usuario, comentarioRevision: "Lista" });
    expect(ev.revisadaEn).toBeInstanceOf(Date);
    expect(ev.finalizadaEn).toBeInstanceOf(Date);
    expect(pr.estado).toBe("en_formulacion");
  });

  it("rechaza una evaluación en espera y devuelve el proyecto al expediente", async () => {
    const { usuario, proyectoId, evaluacionId } = await preparar("esperando_revision");

    expect(await registrarRevision({ evaluacionId, proyectoId, aprobada: false, comentario: "Falta aval", revisorId: usuario })).toBe(true);

    const [ev] = await db.select().from(evaluaciones).where(eq(evaluaciones.id, evaluacionId));
    const [pr] = await db.select().from(proyectos).where(eq(proyectos.id, proyectoId));
    expect(ev).toMatchObject({ estado: "rechazada", comentarioRevision: "Falta aval" });
    expect(pr.estado).toBe("expediente");
  });

  it("no sobrescribe una evaluación ya revisada: solo cuenta la primera decisión", async () => {
    const { usuario, proyectoId, evaluacionId } = await preparar("esperando_revision");
    const otroUsuario = await crearUsuario();

    expect(await registrarRevision({ evaluacionId, proyectoId, aprobada: false, comentario: "Primera", revisorId: usuario })).toBe(true);
    expect(await registrarRevision({ evaluacionId, proyectoId, aprobada: true, comentario: "Segunda", revisorId: otroUsuario })).toBe(false);

    const [ev] = await db.select().from(evaluaciones).where(eq(evaluaciones.id, evaluacionId));
    const [pr] = await db.select().from(proyectos).where(eq(proyectos.id, proyectoId));
    expect(ev).toMatchObject({ estado: "rechazada", revisadaPor: usuario, comentarioRevision: "Primera" });
    expect(pr.estado).toBe("expediente");
  });

  it("ante dos llamadas concurrentes solo una registra la revisión", async () => {
    const { usuario, proyectoId, evaluacionId } = await preparar("esperando_revision");

    const resultados = await Promise.all([
      registrarRevision({ evaluacionId, proyectoId, aprobada: true, comentario: "A", revisorId: usuario }),
      registrarRevision({ evaluacionId, proyectoId, aprobada: true, comentario: "B", revisorId: usuario }),
    ]);

    expect(resultados.filter(Boolean)).toHaveLength(1);
  });

  it("ignora evaluaciones que no están esperando revisión o de otro proyecto", async () => {
    const { usuario, proyectoId, evaluacionId } = await preparar("en_curso");
    expect(await registrarRevision({ evaluacionId, proyectoId, aprobada: true, comentario: null, revisorId: usuario })).toBe(false);

    const esperando = await preparar("esperando_revision");
    expect(
      await registrarRevision({ evaluacionId: esperando.evaluacionId, proyectoId, aprobada: true, comentario: null, revisorId: usuario }),
    ).toBe(false);
  });
});
