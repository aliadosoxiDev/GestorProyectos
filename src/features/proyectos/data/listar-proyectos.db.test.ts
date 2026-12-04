import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, evaluaciones, resultadosRequisito, type EstadoEvaluacion, type Veredicto } from "@/db/schema";
import { crearProyecto, crearRequisitos } from "@test/db/fixtures";
import { listarProyectos } from "./listar-proyectos";

/** Una evaluación con un resultado por veredicto, en el orden dado. */
async function evaluar(proyectoId: string, estado: EstadoEvaluacion, veredictos: Veredicto[], creadaEn: Date) {
  const catalogo = await crearRequisitos(veredictos.map(() => ({ codigo: crypto.randomUUID() })));
  const [evaluacion] = await db.insert(evaluaciones).values({ proyectoId, estado, createdAt: creadaEn }).returning();
  await db.insert(resultadosRequisito).values(
    veredictos.map((veredicto, i) => ({
      evaluacionId: evaluacion.id,
      requisitoId: catalogo[i].id,
      codigo: catalogo[i].codigo,
      nombre: catalogo[i].nombre,
      obligatorio: catalogo[i].obligatorio,
      veredicto,
      justificacion: "Prueba",
    })),
  );
}

const tarjeta = async (id: string) => (await listarProyectos()).find((p) => p.id === id);

describe("listarProyectos contra Postgres", () => {
  it("cuenta solo los documentos de cada proyecto", async () => {
    const [proyecto, otro] = [await crearProyecto(), await crearProyecto()];
    await db.insert(documentos).values(
      [proyecto.id, proyecto.id, otro.id].map((proyectoId) => ({
        proyectoId,
        nombre: "acta.pdf",
        storagePath: `${proyectoId}/${crypto.randomUUID()}`,
        mimeType: "application/pdf",
        tamanoBytes: 10,
      })),
    );

    expect(await tarjeta(proyecto.id)).toMatchObject({ documentos: 2 });
    expect(await tarjeta(otro.id)).toMatchObject({ documentos: 1 });
  });

  it("trae los nombres de los documentos más recientes, hasta cinco", async () => {
    const [proyecto, vacio] = [await crearProyecto(), await crearProyecto()];
    await db.insert(documentos).values(
      Array.from({ length: 6 }, (_, i) => ({
        proyectoId: proyecto.id,
        nombre: `doc-${i}.pdf`,
        storagePath: `${proyecto.id}/${crypto.randomUUID()}`,
        mimeType: "application/pdf",
        tamanoBytes: 10,
        createdAt: new Date(2026, 0, i + 1),
      })),
    );

    expect(await tarjeta(proyecto.id)).toMatchObject({
      documentos: 6,
      documentosRecientes: ["doc-5.pdf", "doc-4.pdf", "doc-3.pdf", "doc-2.pdf", "doc-1.pdf"],
    });
    expect(await tarjeta(vacio.id)).toMatchObject({ documentosRecientes: [] });
  });

  it("sin evaluación no hay completitud", async () => {
    const proyecto = await crearProyecto();

    expect(await tarjeta(proyecto.id)).toMatchObject({ requisitosCumplen: 0, requisitosEvaluables: 0 });
  });

  it("cuenta la última evaluación vigente y deja fuera los que no aplican", async () => {
    const proyecto = await crearProyecto({ estado: "en_revision" });
    await evaluar(proyecto.id, "aprobada", ["cumple"], new Date("2026-01-01"));
    await evaluar(proyecto.id, "esperando_revision", ["cumple", "cumple", "parcial", "no_cumple", "no_aplica"], new Date("2026-02-01"));

    expect(await tarjeta(proyecto.id)).toMatchObject({ requisitosCumplen: 2, requisitosEvaluables: 4 });
  });

  it("ignora las evaluaciones rechazadas o fallidas", async () => {
    const proyecto = await crearProyecto();
    await evaluar(proyecto.id, "aprobada", ["cumple", "no_cumple"], new Date("2026-01-01"));
    await evaluar(proyecto.id, "rechazada", ["cumple", "cumple", "cumple"], new Date("2026-02-01"));
    await evaluar(proyecto.id, "fallida", ["cumple"], new Date("2026-03-01"));

    expect(await tarjeta(proyecto.id)).toMatchObject({ requisitosCumplen: 1, requisitosEvaluables: 2 });
  });
});
