import { describe, expect, it } from "vitest";
import { db } from "@/db";
import {
  certificados,
  documentos,
  evaluaciones,
  formatosLlenados,
  formulaciones,
  ideaciones,
  planesCertificados,
  presupuestos,
  resultadosRequisito,
  type EstadoEvaluacion,
  type Veredicto,
} from "@/db/schema";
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

const tarjeta = async (id: string, ahora?: Date) => (await listarProyectos(ahora)).find((p) => p.id === id);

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

  it("reporta actividadHugo cuando Hugo trabaja o espera respuesta o revisión", async () => {
    const ahora = new Date("2026-06-01T12:00:00Z");
    const haceDosHoras = new Date(ahora.getTime() - 2 * 60 * 60 * 1000);
    const haceMediaHora = new Date(ahora.getTime() - 30 * 60 * 1000);
    const haceDiezMin = new Date(ahora.getTime() - 10 * 60 * 1000);

    const [
      sinTrabajo,
      enIdeacion,
      ideacionVencida,
      conPreguntas,
      ideaPorRevisar,
      enFormatos,
      formatosVencidos,
      enEvaluacion,
      enFormulacion,
      docPorRevisar,
    ] = await Promise.all([
      crearProyecto({ estado: "ideacion" }),
      crearProyecto({ estado: "ideacion" }),
      crearProyecto({ estado: "ideacion" }),
      crearProyecto({ estado: "ideacion" }),
      crearProyecto({ estado: "ideacion" }),
      crearProyecto({ estado: "ideacion" }),
      crearProyecto({ estado: "ideacion" }),
      crearProyecto({ estado: "en_evaluacion" }),
      crearProyecto({ estado: "en_formulacion" }),
      crearProyecto({ estado: "en_formulacion" }),
    ]);

    await db.insert(ideaciones).values([
      // Una corrida vieja sin cerrar no tapa la más reciente ya aprobada.
      { proyectoId: sinTrabajo.id, estado: "investigando", createdAt: haceDosHoras, updatedAt: haceDosHoras },
      { proyectoId: sinTrabajo.id, estado: "aprobada", createdAt: haceDiezMin, updatedAt: haceDiezMin },
      { proyectoId: enIdeacion.id, estado: "investigando", createdAt: haceDiezMin, updatedAt: haceDiezMin },
      { proyectoId: ideacionVencida.id, estado: "ideando", createdAt: haceDosHoras, updatedAt: haceDosHoras },
      { proyectoId: conPreguntas.id, estado: "esperando_respuestas", createdAt: haceDosHoras, updatedAt: haceDosHoras },
      { proyectoId: ideaPorRevisar.id, estado: "esperando_revision", createdAt: haceDiezMin, updatedAt: haceDiezMin },
    ]);

    await db.insert(formatosLlenados).values([
      { proyectoId: enFormatos.id, formato: "carta", estado: "llenando", updatedAt: haceDiezMin },
      { proyectoId: formatosVencidos.id, formato: "carta", estado: "llenando", updatedAt: haceMediaHora },
    ]);

    await db.insert(evaluaciones).values({ proyectoId: enEvaluacion.id, estado: "en_curso", createdAt: haceDiezMin, updatedAt: haceDiezMin });

    await db.insert(formulaciones).values([
      { proyectoId: enFormulacion.id, estado: "redactando", createdAt: haceDiezMin, updatedAt: haceDiezMin },
      { proyectoId: docPorRevisar.id, estado: "esperando_revision", createdAt: haceDiezMin, updatedAt: haceDiezMin },
    ]);

    expect(await tarjeta(sinTrabajo.id, ahora)).toMatchObject({ actividadHugo: null });
    expect(await tarjeta(enIdeacion.id, ahora)).toMatchObject({
      actividadHugo: { etapa: "ideacion", estado: "trabajando", etiqueta: "Hugo investiga…" },
    });
    expect(await tarjeta(ideacionVencida.id, ahora)).toMatchObject({ actividadHugo: null });
    expect(await tarjeta(conPreguntas.id, ahora)).toMatchObject({
      actividadHugo: { etapa: "ideacion", estado: "esperando_respuesta", etiqueta: "Hugo tiene preguntas", accion: "Responder" },
    });
    expect(await tarjeta(ideaPorRevisar.id, ahora)).toMatchObject({
      actividadHugo: { etapa: "ideacion", estado: "por_revisar", etiqueta: "Idea por revisar", accion: "Revisar" },
    });
    expect(await tarjeta(enFormatos.id, ahora)).toMatchObject({
      actividadHugo: { etapa: "formatos", estado: "trabajando", etiqueta: "Hugo llena formatos…" },
    });
    expect(await tarjeta(formatosVencidos.id, ahora)).toMatchObject({ actividadHugo: null });
    expect(await tarjeta(enEvaluacion.id, ahora)).toMatchObject({
      actividadHugo: { etapa: "evaluacion", estado: "trabajando", etiqueta: "Hugo evalúa…" },
    });
    expect(await tarjeta(enFormulacion.id, ahora)).toMatchObject({
      actividadHugo: { etapa: "formulacion", estado: "trabajando", etiqueta: "Hugo redacta…" },
    });
    expect(await tarjeta(docPorRevisar.id, ahora)).toMatchObject({
      actividadHugo: { etapa: "formulacion", estado: "por_revisar", etiqueta: "Documento por revisar", accion: "Revisar" },
    });
  });

  it("reporta los certificados y el presupuesto en marcha, sin contar los quitados ni los vencidos", async () => {
    const ahora = new Date("2026-06-01T12:00:00Z");
    const haceDiezMin = new Date(ahora.getTime() - 10 * 60_000);
    const haceUnaHora = new Date(ahora.getTime() - 60 * 60_000);
    const [redactando, quitado, vencido, preparando, armando, armadoPerdido] = await Promise.all(Array.from({ length: 6 }, () => crearProyecto()));

    await db.insert(certificados).values([
      { proyectoId: redactando.id, tipo: "unico", estado: "listo", updatedAt: haceDiezMin },
      { proyectoId: redactando.id, tipo: "afectacion", estado: "redactando", updatedAt: haceDiezMin },
      { proyectoId: quitado.id, tipo: "unico", estado: "pendiente", descartado: true, updatedAt: haceDiezMin },
      { proyectoId: vencido.id, tipo: "unico", estado: "redactando", updatedAt: haceUnaHora },
    ]);
    await db.insert(planesCertificados).values({ proyectoId: preparando.id, estado: "redactando", updatedAt: haceDiezMin });
    await db.insert(presupuestos).values([
      { proyectoId: armando.id, estado: "armando", armandoDesde: haceDiezMin, updatedAt: haceDiezMin },
      { proyectoId: armadoPerdido.id, estado: "armando", armandoDesde: haceUnaHora, updatedAt: haceDiezMin },
    ]);

    expect(await tarjeta(redactando.id, ahora)).toMatchObject({ actividadHugo: { etapa: "certificados", etiqueta: "Hugo redacta certificados…" } });
    expect(await tarjeta(quitado.id, ahora)).toMatchObject({ actividadHugo: null });
    expect(await tarjeta(vencido.id, ahora)).toMatchObject({ actividadHugo: null });
    expect(await tarjeta(preparando.id, ahora)).toMatchObject({ actividadHugo: { etapa: "certificados", etiqueta: "Hugo prepara certificados…" } });
    expect(await tarjeta(armando.id, ahora)).toMatchObject({ actividadHugo: { etapa: "presupuesto", estado: "trabajando" } });
    expect(await tarjeta(armadoPerdido.id, ahora)).toMatchObject({ actividadHugo: null });
  });
});
