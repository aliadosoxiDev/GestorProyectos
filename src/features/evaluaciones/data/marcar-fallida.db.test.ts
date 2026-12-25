import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { evaluaciones, proyectos, resultadosRequisito } from "@/db/schema";
import { crearEvaluacion, crearProyecto, crearRequisitos } from "@test/db/fixtures";
import { obtenerProyecto } from "@/features/proyectos/data/obtener-proyecto";
import { consolidarCorridas } from "../domain/consolidar";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";
import { limiteVencimiento } from "../domain/estados";
import { avanzarEvaluacion } from "./avanzar-evaluacion";
import { evaluacionSigue } from "./evaluacion-sigue";
import { guardarResultados } from "./guardar-resultados";
import { marcarEnCurso } from "./marcar-en-curso";
import { marcarFallida } from "./marcar-fallida";
import { obtenerUltimaEvaluacion } from "./obtener-ultima-evaluacion";

async function preparar() {
  const proyecto = await crearProyecto({ estado: "expediente" });
  const evaluacion = await crearEvaluacion(proyecto.id);
  return { evaluacionId: evaluacion.id, proyectoId: proyecto.id };
}

const estados = async ({ evaluacionId, proyectoId }: { evaluacionId: string; proyectoId: string }) => ({
  evaluacion: (await db.query.evaluaciones.findFirst({ where: eq(evaluaciones.id, evaluacionId) }))!.estado,
  proyecto: (await db.query.proyectos.findFirst({ where: eq(proyectos.id, proyectoId) }))!.estado,
});

const guardar = (ids: { evaluacionId: string; proyectoId: string }) =>
  guardarResultados({
    ...ids,
    salida: consolidarCorridas([
      {
        resumen: "Completo.",
        riesgos: [],
        cartaSolicitud: null,
        resultados: [{ codigo: "R01", comprobaciones: [], veredicto: "cumple", justificacion: "Está.", documentosSoporte: [], accionRequerida: null }],
      },
    ]),
    modelo: "m",
    omitidos: [],
    referenciaOmitida: [],
    usage: { entrada: 0, salida: 0, cacheLectura: 0, cacheEscritura: 0 },
    huella: null,
    versiones: [],
  });

describe("detener una evaluación contra Postgres", () => {
  it("devuelve el proyecto al expediente, y la corrida no la revive ni guarda", async () => {
    await crearRequisitos([{ codigo: "R01" }]);
    const ids = await preparar();
    expect(await marcarEnCurso(ids)).toBe(true);
    expect(await estados(ids)).toEqual({ evaluacion: "en_curso", proyecto: "en_evaluacion" });

    expect(await marcarFallida({ evaluacionId: ids.evaluacionId, error: "Detenida" })).toBe(true);
    expect(await evaluacionSigue(ids.evaluacionId)).toBe(false);
    expect(await marcarEnCurso(ids)).toBe(false);
    expect(await guardar(ids)).toBe(false);
    expect(await estados(ids)).toEqual({ evaluacion: "fallida", proyecto: "expediente" });
    expect(await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, ids.evaluacionId))).toEqual([]);
  });

  it("detener una reevaluación deja vigente la anterior, con su etapa. Si falla, no", async () => {
    await crearRequisitos([{ codigo: "R01" }]);
    const ids = await preparar();
    const { evaluacionId: anterior, proyectoId } = ids;
    await marcarEnCurso(ids);
    await guardar(ids);

    const reevaluar = async (error: string) => {
      const { id: evaluacionId } = await crearEvaluacion(proyectoId);
      await marcarEnCurso({ evaluacionId, proyectoId });
      expect((await obtenerUltimaEvaluacion(proyectoId))?.id).toBe(evaluacionId);
      await marcarFallida({ evaluacionId, error });
      return evaluacionId;
    };
    await reevaluar(DETENIDO_POR_EL_EQUIPO);
    expect((await obtenerUltimaEvaluacion(proyectoId))?.id).toBe(anterior);
    const visible = (await obtenerProyecto(proyectoId))!;
    expect(visible.estado).toBe("en_revision");
    expect(visible.evaluaciones.map((e) => [e.id, e.resultados.length])).toEqual([[anterior, 1]]);

    const fallida = await reevaluar("Sin red");
    expect((await obtenerUltimaEvaluacion(proyectoId))?.id).toBe(fallida);
    expect((await obtenerProyecto(proyectoId))!.estado).toBe("expediente");
  });

  it("no toca una que ya terminó", async () => {
    await crearRequisitos([{ codigo: "R01" }]);
    const ids = await preparar();
    await marcarEnCurso(ids);
    expect(await guardar(ids)).toBe(true);
    expect(await marcarFallida({ evaluacionId: ids.evaluacionId, error: "Tarde" })).toBe(false);
    expect(await estados(ids)).toEqual({ evaluacion: "esperando_revision", proyecto: "en_revision" });
  });

  it("detenerla en la cola no cambia la etapa del proyecto", async () => {
    const ids = await preparar();
    await db.update(proyectos).set({ estado: "en_formulacion" }).where(eq(proyectos.id, ids.proyectoId));
    expect(await marcarFallida({ evaluacionId: ids.evaluacionId, error: "Detenida" })).toBe(true);
    expect((await estados(ids)).proyecto).toBe("en_formulacion");
  });

  it("solo vence la que no avanza hace rato", async () => {
    const { evaluacionId } = await preparar();
    const vencer = () => marcarFallida({ evaluacionId, error: "Vencida", sinAvanzarDesde: limiteVencimiento() });
    const envejecer = () => db.execute(sql`update evaluaciones set updated_at = now() - interval '2 hours' where id = ${evaluacionId}`);
    expect(await vencer()).toBe(false);
    await envejecer();
    await avanzarEvaluacion(evaluacionId);
    expect(await vencer()).toBe(false);
    await envejecer();
    expect(await vencer()).toBe(true);
  });
});
