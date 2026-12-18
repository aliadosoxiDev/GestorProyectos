import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { evaluaciones, resultadosRequisito } from "@/db/schema";
import { crearEvaluacion, crearProyecto, crearRequisitos } from "@test/db/fixtures";
import { obtenerInsumosRadicacion } from "./obtener-insumos-radicacion";

describe("obtenerInsumosRadicacion contra Postgres", () => {
  it("null si el proyecto no existe", async () => {
    expect(await obtenerInsumosRadicacion("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("sin formulación, evaluación ni presupuesto devuelve los vacíos", async () => {
    const proyecto = await crearProyecto({ estado: "en_formulacion", opcion: "convenio", fase: "prefactibilidad" });
    expect(await obtenerInsumosRadicacion(proyecto.id)).toEqual({
      estado: "en_formulacion",
      proyecto: { opcion: "convenio", fase: "prefactibilidad" },
      formulacion: null,
      evaluacion: null,
      presupuesto: null,
      costoEstimado: null,
    });
  });

  it("trae solo los obligatorios que no cumplen de la última evaluación", async () => {
    const proyecto = await crearProyecto({ estado: "en_formulacion" });
    const [r1, r2, r3] = await crearRequisitos([{ codigo: "RAD-01" }, { codigo: "RAD-02" }, { codigo: "RAD-03" }]);
    const anterior = await crearEvaluacion(proyecto.id);
    await db.update(evaluaciones).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(evaluaciones.id, anterior.id));
    const ultima = await crearEvaluacion(proyecto.id);
    await db.update(evaluaciones).set({ estado: "aprobada" }).where(eq(evaluaciones.id, ultima.id));

    const resultado = (requisitoId: string, codigo: string, evaluacionId: string, obligatorio: boolean, veredicto: "cumple" | "no_cumple") => ({
      evaluacionId, requisitoId, codigo, nombre: `Requisito ${codigo}`, obligatorio, veredicto, justificacion: "Prueba",
    });
    await db.insert(resultadosRequisito).values([
      resultado(r1.id, "RAD-01", ultima.id, true, "no_cumple"),
      resultado(r2.id, "RAD-02", ultima.id, false, "no_cumple"),
      resultado(r3.id, "RAD-03", ultima.id, true, "cumple"),
      resultado(r3.id, "RAD-03", anterior.id, true, "no_cumple"),
    ]);

    const insumos = await obtenerInsumosRadicacion(proyecto.id);
    expect(insumos?.evaluacion).toEqual({ estado: "aprobada", obligatoriosIncumplidos: ["RAD-01 Requisito RAD-01"] });
  });
});
