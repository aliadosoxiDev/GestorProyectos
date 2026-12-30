import catalogos from "../../../../contenido/catalogos-rpc-mga.json";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, evaluaciones, excepcionesRadicacion, parametrosEvaluacion, resultadosRequisito } from "@/db/schema";
import { crearDocumentoConVersion, crearEvaluacion, crearProyecto, crearRequisitos } from "@test/db/fixtures";
import { obtenerInsumosRadicacion } from "./obtener-insumos-radicacion";

describe("obtenerInsumosRadicacion contra Postgres", () => {
  it("null si el proyecto no existe", async () => {
    expect(await obtenerInsumosRadicacion("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("sin formulación, evaluación ni presupuesto devuelve los vacíos", async () => {
    const proyecto = await crearProyecto({ estado: "en_formulacion", opcion: "convenio", fase: "prefactibilidad" });
    expect(await obtenerInsumosRadicacion(proyecto.id)).toEqual({
      estado: "en_formulacion",
      proyecto: {
        modalidad: "oxi_reconstruccion",
        opcion: "convenio",
        fase: "prefactibilidad",
        lineaInversion: null,
        tipologia: null,
        departamento: null,
        municipios: [],
        otrosTerritorios: [],
      },
      formulacion: null,
      evaluacion: null,
      presupuesto: null,
      costoEstimado: null,
      idea: null,
      documentos: 0,
      alcance: { porConfirmar: 0, atrasadas: [] },
      soportes: [],
      modelo: null,
      catalogoDnp: new Map(),
      observaciones: [],
      parametrosEvaluacion: [],
    });
  });

  it("conserva el catálogo del piloto con las RPC de cero", async () => {
    const proyecto = await crearProyecto({ estado: "en_formulacion" });
    await db.insert(parametrosEvaluacion).values({
      codigo: "piloto", nombre: "Piloto", tasaDescuento: 0.09, fuente: "Prueba", vigenteDesde: "2026-12-19", piloto: true, catalogos,
    });
    const insumos = await obtenerInsumosRadicacion(proyecto.id);
    expect(insumos?.parametrosEvaluacion?.[0]).toMatchObject({ piloto: true, rpcEstandar: null, catalogos });
  });

  it("trae los parámetros de evaluación cargados, del más reciente al más antiguo", async () => {
    const proyecto = await crearProyecto({ estado: "en_formulacion" });
    const fila = { tasaDescuento: 0.09, rpcEstandar: 0.8, fuente: "Prueba", vigenteHasta: null };
    await db.insert(parametrosEvaluacion).values([
      { ...fila, codigo: "viejo", nombre: "Viejo", vigenteDesde: "2020-01-01" },
      { ...fila, codigo: "nuevo", nombre: "Nuevo", vigenteDesde: "2025-01-01" },
    ]);
    const insumos = await obtenerInsumosRadicacion(proyecto.id);
    expect(insumos?.parametrosEvaluacion?.map((p) => p.codigo)).toEqual(["nuevo", "viejo"]);
    expect(insumos?.parametrosEvaluacion?.[0]).toMatchObject({ tasaDescuento: 0.09, rpcEstandar: 0.8, fuente: "Prueba" });
  });

  it("trae solo los obligatorios que no cumplen de la última evaluación, con su etapa y su excepción vigente", async () => {
    const proyecto = await crearProyecto({ estado: "en_formulacion" });
    const [r1, r2, r3] = await crearRequisitos([
      { codigo: "RAD-01", exigibleDesde: "radicacion", exceptuable: true },
      { codigo: "RAD-02" },
      { codigo: "RAD-03" },
    ]);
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

    const [vigente] = await db
      .insert(excepcionesRadicacion)
      .values([
        { proyectoId: proyecto.id, requisitoId: r1.id, codigo: "RAD-01", motivo: "Retirada", retiradaEn: new Date() },
        { proyectoId: proyecto.id, requisitoId: r1.id, codigo: "RAD-01", motivo: "Llega con la radicación" },
      ])
      .returning()
      .then((filas) => filas.filter((f) => !f.retiradaEn));

    const insumos = await obtenerInsumosRadicacion(proyecto.id);
    expect(insumos?.evaluacion).toEqual({
      estado: "aprobada",
      obligatoriosIncumplidos: [
        {
          requisitoId: r1.id,
          codigo: "RAD-01",
          nombre: "Requisito RAD-01",
          exigibleDesde: "radicacion",
          verificaCon: "expediente",
          responsable: null,
          exceptuable: true,
          excepcion: { id: vigente.id, motivo: "Llega con la radicación" },
        },
      ],
    });
  });

  it("cuenta los documentos vigentes del expediente y no los eliminados", async () => {
    const proyecto = await crearProyecto({ estado: "expediente" });
    await crearDocumentoConVersion(proyecto.id, "uno.pdf");
    const eliminado = await crearDocumentoConVersion(proyecto.id, "dos.pdf");
    await db.update(documentos).set({ eliminadoEn: new Date() }).where(eq(documentos.id, eliminado.id));
    expect((await obtenerInsumosRadicacion(proyecto.id))?.documentos).toBe(1);
  });
});
