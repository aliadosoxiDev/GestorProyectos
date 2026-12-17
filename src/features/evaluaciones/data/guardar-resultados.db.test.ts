import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { evaluaciones, evaluacionVersiones, proyectos, requisitos, resultadosRequisito } from "@/db/schema";
import { crearDocumentoConVersion, crearEvaluacion, crearProyecto, crearRequisitos } from "@test/db/fixtures";
import type { SalidaEvaluador } from "../schemas";
import { consolidarCorridas } from "../domain/consolidar";
import { guardarResultados } from "./guardar-resultados";

const usage = { entrada: 1_000, salida: 200, cacheLectura: 50, cacheEscritura: 10 };

function corrida(resultados: Partial<SalidaEvaluador["resultados"][number]>[]): SalidaEvaluador {
  return {
    resumen: "Faltan soportes.",
    riesgos: [{ codigo: "R01", severidad: "media", descripcion: "Sin estudio de suelos" }],
    cartaSolicitud: null,
    resultados: resultados.map((r) => ({
      codigo: "R01",
      comprobaciones: [],
      veredicto: "cumple",
      justificacion: "Está en el expediente.",
      documentosSoporte: [],
      accionRequerida: null,
      ...r,
    })),
  };
}

/** Una evaluación de una sola corrida. */
const salida = (resultados: Partial<SalidaEvaluador["resultados"][number]>[]) => consolidarCorridas([corrida(resultados)]);

async function preparar() {
  const proyecto = await crearProyecto({ estado: "en_evaluacion" });
  const catalogo = await crearRequisitos([{ codigo: "R01" }, { codigo: "R02" }, { codigo: "R03", activo: false }]);
  const evaluacion = await crearEvaluacion(proyecto.id);
  return { proyecto, evaluacion, idPorCodigo: new Map(catalogo.map((r) => [r.codigo, r.id])) };
}

describe("guardarResultados contra Postgres", () => {
  it("guarda un resultado por requisito activo y descarta los códigos que no conoce", async () => {
    const { proyecto, evaluacion, idPorCodigo } = await preparar();

    await guardarResultados({
      evaluacionId: evaluacion.id,
      proyectoId: proyecto.id,
      salida: salida([
        { codigo: "R01" },
        { codigo: "R02", veredicto: "no_cumple", accionRequerida: "Aportar el certificado" },
        { codigo: "R03" },
        { codigo: "INVENTADO" },
      ]),
      modelo: "claude-sonnet-5-5",
      omitidos: ["manual.pdf"],
      referenciaOmitida: ["Manual Operativo OXI-R"],
      usage,
      huella: null,
      versiones: [],
    });

    const filas = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect(filas.map((f) => [f.requisitoId, f.veredicto]).sort()).toEqual(
      [
        [idPorCodigo.get("R01"), "cumple"],
        [idPorCodigo.get("R02"), "no_cumple"],
      ].sort(),
    );
    const [guardada] = await db.select().from(evaluaciones).where(eq(evaluaciones.id, evaluacion.id));
    expect(guardada).toMatchObject({
      estado: "esperando_revision",
      modelo: "claude-sonnet-5-5",
      tokensEntrada: 1_000,
      documentosOmitidos: ["manual.pdf"],
      referenciaOmitida: ["Manual Operativo OXI-R"],
    });
    const [actualizado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(actualizado.estado).toBe("en_revision");
  });

  it("guarda contra el catálogo de la opción y la fase del proyecto", async () => {
    const proyecto = await crearProyecto({ estado: "en_evaluacion", opcion: "convenio", fase: "prefactibilidad" });
    const catalogo = await crearRequisitos([
      { codigo: "R01" },
      { codigo: "R01", opcion: "convenio", fase: "prefactibilidad" },
      { codigo: "R02", opcion: "convenio", fase: "factibilidad" },
    ]);
    const evaluacion = await crearEvaluacion(proyecto.id);

    await guardarResultados({
      evaluacionId: evaluacion.id,
      proyectoId: proyecto.id,
      salida: salida([{ codigo: "R01" }, { codigo: "R02" }]),
      modelo: "claude-sonnet-5-5",
      omitidos: [],
      referenciaOmitida: [],
      usage,
      huella: null,
      versiones: [],
    });

    const filas = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    const delCatalogo = catalogo.find((r) => r.opcion === "convenio" && r.fase === "prefactibilidad");
    expect(filas.map((f) => f.requisitoId)).toEqual([delCatalogo?.id]);
  });

  it("copia el requisito como era al evaluar, aunque después se edite", async () => {
    const { proyecto, evaluacion, idPorCodigo } = await preparar();
    await guardarResultados({
      evaluacionId: evaluacion.id,
      proyectoId: proyecto.id,
      salida: salida([{ codigo: "R01" }]),
      modelo: "claude-sonnet-5-5",
      omitidos: [],
      referenciaOmitida: [],
      usage,
      huella: null,
      versiones: [],
    });
    await db.update(requisitos).set({ nombre: "Nombre nuevo", obligatorio: false }).where(eq(requisitos.id, idPorCodigo.get("R01")!));

    const [fila] = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect(fila).toMatchObject({ codigo: "R01", nombre: "Requisito R01", obligatorio: true });
  });

  it("un reintento reemplaza los resultados en vez de duplicarlos", async () => {
    const { proyecto, evaluacion } = await preparar();
    const base = { evaluacionId: evaluacion.id, proyectoId: proyecto.id, modelo: "claude-sonnet-5-5", omitidos: [], referenciaOmitida: [], usage, huella: null, versiones: [] };

    await guardarResultados({ ...base, salida: salida([{ codigo: "R01" }, { codigo: "R02" }]) });
    await guardarResultados({ ...base, salida: salida([{ codigo: "R01", veredicto: "parcial" }]) });

    const filas = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect(filas.map((f) => f.veredicto)).toEqual(["parcial"]);
  });

  it("dos guardados simultáneos dejan un único juego de resultados", async () => {
    const { proyecto, evaluacion } = await preparar();
    const base = { evaluacionId: evaluacion.id, proyectoId: proyecto.id, modelo: "claude-sonnet-5-5", omitidos: [], referenciaOmitida: [], usage, huella: null, versiones: [] };

    await Promise.allSettled([
      guardarResultados({ ...base, salida: salida([{ codigo: "R01" }, { codigo: "R02" }]) }),
      guardarResultados({ ...base, salida: salida([{ codigo: "R01" }, { codigo: "R02" }]) }),
    ]);

    const filas = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect(filas).toHaveLength(2);
  });

  it("guarda los votos y las discrepancias de varias corridas", async () => {
    const { proyecto, evaluacion, idPorCodigo } = await preparar();
    const discrepante = corrida([{ codigo: "R01", veredicto: "parcial", justificacion: "Falta la firma." }]);
    discrepante.riesgos = [];

    await guardarResultados({
      evaluacionId: evaluacion.id,
      proyectoId: proyecto.id,
      salida: consolidarCorridas([corrida([{ codigo: "R01" }]), discrepante, corrida([{ codigo: "R01" }])]),
      modelo: "claude-sonnet-5-5",
      omitidos: [],
      referenciaOmitida: [],
      usage,
      huella: null,
      versiones: [],
    });

    const [fila] = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect(fila).toMatchObject({
      requisitoId: idPorCodigo.get("R01"),
      veredicto: "cumple",
      votos: { cumple: 2, parcial: 1, no_cumple: 0, no_aplica: 0 },
      discrepancias: [{ veredicto: "parcial", justificacion: "Falta la firma.", corridas: 1 }],
    });
    const [guardada] = await db.select().from(evaluaciones).where(eq(evaluaciones.id, evaluacion.id));
    expect(guardada.corridas).toBe(3);
    expect(guardada.riesgos).toEqual([{ codigo: "R01", severidad: "media", descripcion: "Sin estudio de suelos", corridas: 2 }]);
  });

  it("una sola corrida no guarda votos", async () => {
    const { proyecto, evaluacion } = await preparar();
    await guardarResultados({
      evaluacionId: evaluacion.id,
      proyectoId: proyecto.id,
      salida: salida([{ codigo: "R01" }]),
      modelo: "claude-sonnet-5-5",
      omitidos: [],
      referenciaOmitida: [],
      usage,
      huella: null,
      versiones: [],
    });
    const [fila] = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect(fila).toMatchObject({ votos: null, discrepancias: [] });
  });

  it("guarda las respuestas con la pregunta del catálogo como era al evaluar", async () => {
    const { proyecto, evaluacion, idPorCodigo } = await preparar();
    await db
      .update(requisitos)
      .set({
        comprobaciones: [{ id: "R01.1", pregunta: "¿Está firmada?", fuente: "Manual, pág. 3", condicion: null, tipologias: [] }],
      })
      .where(eq(requisitos.id, idPorCodigo.get("R01")!));

    const conRespuesta = (respuesta: "si" | "no") =>
      corrida([
        {
          codigo: "R01",
          veredicto: respuesta === "si" ? "cumple" : "no_cumple",
          comprobaciones: [
            { id: "R01.1", respuesta, evidencia: `Carta, pág. 1 (${respuesta})` },
            { id: "R01.9", respuesta: "si", evidencia: "No está en el catálogo" },
          ],
        },
      ]);

    await guardarResultados({
      evaluacionId: evaluacion.id,
      proyectoId: proyecto.id,
      salida: consolidarCorridas([conRespuesta("si"), conRespuesta("no"), conRespuesta("si")]),
      modelo: "claude-sonnet-5-5",
      omitidos: [],
      referenciaOmitida: [],
      usage,
      huella: null,
      versiones: [],
    });

    const [fila] = await db.select().from(resultadosRequisito).where(eq(resultadosRequisito.evaluacionId, evaluacion.id));
    expect(fila.veredicto).toBe("cumple");
    expect(fila.comprobaciones).toEqual([
      {
        id: "R01.1",
        pregunta: "¿Está firmada?",
        fuente: "Manual, pág. 3",
        condicion: null,
        respuesta: "si",
        evidencia: "Carta, pág. 1 (si)",
        votos: { si: 2, no: 1, no_aplica: 0 },
      },
    ]);
  });

  it("registra las versiones que leyó, marca las omitidas y descarta las que ya no existen", async () => {
    const { proyecto, evaluacion } = await preparar();
    const leido = await crearDocumentoConVersion(proyecto.id, "mga.pdf");
    const parcial = await crearDocumentoConVersion(proyecto.id, "anexos.pdf");
    const omitido = await crearDocumentoConVersion(proyecto.id, "anexos.pdf");
    const base = {
      evaluacionId: evaluacion.id,
      proyectoId: proyecto.id,
      salida: salida([{ codigo: "R01" }]),
      modelo: "claude-sonnet-5-5",
      omitidos: ["anexos.pdf"],
      referenciaOmitida: [],
      usage,
      huella: null,
      versiones: [
        { versionId: leido.versionId, nombre: "mga.pdf", cobertura: "lotes" as const },
        { versionId: parcial.versionId, nombre: "anexos.pdf", cobertura: "recortado" as const },
        { versionId: omitido.versionId, nombre: "anexos.pdf" },
        { versionId: crypto.randomUUID(), nombre: "borrado.pdf" },
      ],
    };

    await guardarResultados(base);
    // Un reintento del paso de Inngest no duplica las filas.
    await guardarResultados(base);

    const filas = await db.select().from(evaluacionVersiones).where(eq(evaluacionVersiones.evaluacionId, evaluacion.id));
    expect(filas.find((v) => v.versionId === leido.versionId)).toMatchObject({ cobertura: "lotes", leida: true });
    expect(filas.find((v) => v.versionId === parcial.versionId)).toMatchObject({ cobertura: "recortado", leida: true });
    expect(filas.map((f) => [f.nombre, f.leida]).sort()).toEqual([
      ["anexos.pdf", false],
      ["anexos.pdf", true],
      ["mga.pdf", true],
    ]);
  });
});
