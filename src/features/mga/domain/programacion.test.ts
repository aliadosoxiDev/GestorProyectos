import { describe, expect, it } from "vitest";
import type { ModeloMga } from "@/db/schema/modelos-mga";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { modeloMgaSchema } from "../schemas";
import { operarModelo } from "../operar";
import { armarModelo, type FuentesArmado } from "./armado";
import { revisarCoherencia } from "./coherencia";
import { aplicarOperacionesModelo, datosDelModelo, type AutoriaCambio, type OperacionModelo } from "./operaciones";
import { revisarReferencias } from "./referencias";

/** La evaluación y la programación del modelo (fase 7): método, fuentes, focalización y metas por vigencia. */

const AHORA = new Date("2026-12-19T12:00:00.000Z");

let n = 0;
function autoria(autor: string | null = null): AutoriaCambio {
  return { autor, ahora: AHORA, nuevoId: () => `nuevo-${++n}` };
}

function operar(m: ModeloMga, operaciones: OperacionModelo[]) {
  const resultado = operarModelo(m, operaciones, autoria("u1"));
  if ("error" in resultado) throw new Error(resultado.error);
  return resultado;
}

const codigos = (m: ModeloMga) => revisarCoherencia(m, { municipios: ["Mistrató"], presupuesto: null }).map((o) => o.codigo);

describe("evaluación", () => {
  it("reemplaza la RPC por clave, valida la hoja y limpia las filas al cambiar de catálogo", () => {
    const inicial = operar(modeloCoherente(), [
      { op: "evaluacion", parametros: "piloto" },
      { op: "clasificarRpc", clave: "partida:p1", fila: 5 },
      { op: "clasificarRpc", clave: "partida:p1", fila: 11 },
    ]).modelo;
    expect(inicial.evaluacion.clasificaciones).toEqual([{ clave: "partida:p1", fila: 11 }]);
    expect(operarModelo(inicial, [{ op: "clasificarRpc", clave: "partida:p1", fila: 355 }], autoria())).toHaveProperty("error");
    expect(operar(inicial, [{ op: "evaluacion", parametros: "otro" }]).modelo.evaluacion.clasificaciones).toBeUndefined();
  });

  it("un ítem va clasificado o desglosado, no los dos, y el desglose se va con el catálogo", () => {
    const partes = [{ fila: 4, valor: 10 }, { fila: 5, valor: 20 }];
    const desglosar = { op: "desglosarInsumo", partidaId: "p1", partes, respaldo: { tipo: "confirmado", por: "u1", cita: null } } as const;
    const inicial = operar(modeloCoherente(), [{ op: "evaluacion", parametros: "piloto" }, { op: "clasificarRpc", clave: "partida:p1", fila: 5 }, desglosar]).modelo;
    expect(inicial.evaluacion).toMatchObject({ clasificaciones: [], desgloses: [{ partidaId: "p1", partes }] });
    expect(operar(inicial, [{ op: "clasificarRpc", clave: "partida:p1", fila: 5 }]).modelo.evaluacion.desgloses).toEqual([]);
    expect(operar(inicial, [{ op: "evaluacion", parametros: "otro" }]).modelo.evaluacion.desgloses).toBeUndefined();
    for (const malas of [[], [{ fila: 2, valor: 1 }], [{ fila: 5, valor: 0 }], [partes[0], partes[0]]]) {
      expect(operarModelo(inicial, [{ ...desglosar, partes: malas }], autoria())).toHaveProperty("error");
    }
  });

  it("fija el método, el año 0, el horizonte y los parámetros, y valida los rangos", () => {
    const { modelo, cambios } = operar(modeloCoherente(), [{ op: "evaluacion", metodo: "costo_eficiencia", anioInicio: 2027, horizonteAnios: 10, parametros: " dnp-2025 " }]);
    expect(modelo.evaluacion).toEqual({ metodo: "costo_eficiencia", anioInicio: 2027, horizonteAnios: 10, parametros: "dnp-2025" });
    expect(cambios[0]).toContain("costo-eficiencia");
    expect(aplicarOperacionesModelo(modeloCoherente(), [{ op: "evaluacion", horizonteAnios: 0 }], autoria())).toEqual({ error: "El horizonte de evaluación va de 1 a 50 años." });
    expect(aplicarOperacionesModelo(modeloCoherente(), [{ op: "evaluacion" }], autoria())).toHaveProperty("error");
  });
});

describe("fuentes de financiación y focalización", () => {
  it("agrega una fuente y una focalización con su cifra, y las quita", () => {
    const agregado = operar(modeloCoherente(), [
      { op: "agregarFuente", tipo: "oxi", entidad: "Contribuyente", vigencia: 2027 },
      { op: "agregarFocalizacion", categoria: "Víctimas del conflicto" },
    ]);
    const [fuente, foco] = agregado.nuevos;
    const conCifras = operar(agregado.modelo, [
      { op: "fijarDato", ruta: { dato: "fuente", id: fuente }, valor: 5_000_000, respaldo: { tipo: "confirmado", por: "u1", cita: null } },
      { op: "fijarDato", ruta: { dato: "focalizacion", id: foco }, valor: 30, respaldo: { tipo: "sin_respaldo", nota: null } },
      { op: "cambiarFuente", id: fuente, tipo: "entidad_territorial", vigencia: 2028 },
    ]);
    expect(conCifras.modelo.programacion.fuentes[0]).toMatchObject({ tipo: "entidad_territorial", vigencia: 2028, valor: { valor: 5_000_000 } });
    expect(conCifras.cambios[0]).toBe("fijó el aporte de «Contribuyente» en 2027 en 5.000.000 (confirmado)");
    expect(datosDelModelo(conCifras.modelo).map((d) => d.nombre)).toContain("los beneficiarios de la focalización «Víctimas del conflicto»");
    expect(modeloMgaSchema.safeParse(conCifras.modelo).success).toBe(true);

    const sinFuente = operar(conCifras.modelo, [{ op: "quitar", id: fuente }, { op: "quitar", id: foco }]);
    expect(sinFuente.modelo.programacion).toMatchObject({ fuentes: [], focalizacion: [] });
  });

  it("una fuente no aporta un valor negativo", () => {
    const { modelo, nuevos } = operar(modeloCoherente(), [{ op: "agregarFuente", tipo: "oxi", entidad: "Contribuyente", vigencia: 2027 }]);
    const negativo = aplicarOperacionesModelo(modelo, [{ op: "fijarDato", ruta: { dato: "fuente", id: nuevos[0] }, valor: -1, respaldo: { tipo: "sin_respaldo", nota: null } }], autoria());
    expect(negativo).toHaveProperty("error");
  });

  it("la coherencia avisa una fuente sin valor y una focalización que pasa de la población objetivo", () => {
    const { modelo, nuevos } = operar(modeloCoherente(), [
      { op: "agregarFuente", tipo: "oxi", entidad: "Contribuyente", vigencia: 2027 },
      { op: "agregarFocalizacion", categoria: "Mujeres" },
    ]);
    expect(codigos(modelo)).toEqual(expect.arrayContaining(["fuente_sin_valor", "focalizacion_sin_cifra"]));
    const pasa = operar(modelo, [{ op: "fijarDato", ruta: { dato: "focalizacion", id: nuevos[1] }, valor: 500, respaldo: { tipo: "sin_respaldo", nota: null } }]);
    expect(codigos(pasa.modelo)).toContain("focalizacion_supera_objetivo");
    expect(revisarCoherencia(pasa.modelo, { municipios: ["Mistrató"], presupuesto: null }).every((o) => o.severidad !== "alta")).toBe(true);
  });
});

describe("metas por vigencia", () => {
  it("fija, cambia y quita la meta de un indicador en una vigencia", () => {
    const una = operar(modeloCoherente(), [
      { op: "metaVigencia", indicadorId: "indicador", vigencia: 2028, meta: 0.5 },
      { op: "metaVigencia", indicadorId: "indicador", vigencia: 2027, meta: 0.25 },
      { op: "metaVigencia", indicadorId: "indicador", vigencia: 2028, meta: 0.75 },
    ]);
    expect(una.modelo.programacion.metasPorVigencia).toEqual([
      { indicadorId: "indicador", vigencia: 2027, meta: 0.25 },
      { indicadorId: "indicador", vigencia: 2028, meta: 0.75 },
    ]);
    // La meta del indicador es 1: las vigencias suman 1.
    expect(codigos(una.modelo)).not.toContain("metas_vigencia_no_cuadran");

    const quitada = operar(una.modelo, [{ op: "metaVigencia", indicadorId: "indicador", vigencia: 2027, meta: null }]);
    expect(codigos(quitada.modelo)).toContain("metas_vigencia_no_cuadran");
    expect(aplicarOperacionesModelo(quitada.modelo, [{ op: "metaVigencia", indicadorId: "indicador", vigencia: 2027, meta: null }], autoria())).toHaveProperty("error");
    expect(aplicarOperacionesModelo(modeloCoherente(), [{ op: "metaVigencia", indicadorId: "nada", vigencia: 2027, meta: 1 }], autoria())).toHaveProperty("error");
  });

  it("quitar un indicador se lleva sus metas por vigencia", () => {
    const { modelo } = operar(modeloCoherente(), [{ op: "metaVigencia", indicadorId: "indicador", vigencia: 2027, meta: 1 }]);
    const resultado = operar(modelo, [{ op: "quitar", id: "indicador" }]);
    expect(resultado.modelo.programacion.metasPorVigencia).toEqual([]);
    expect(resultado.cambios[0]).toContain("con su meta por vigencia");
  });

  it("revisarReferencias marca una meta de un indicador que no existe o repetida", () => {
    const m = modeloCoherente();
    m.programacion.metasPorVigencia = [
      { indicadorId: "nada", vigencia: 2027, meta: 1 },
      { indicadorId: "indicador", vigencia: 2027, meta: 1 },
      { indicadorId: "indicador", vigencia: 2027, meta: 2 },
    ];
    expect(revisarReferencias(m)).toHaveLength(2);
  });
});

describe("armado y esquema", () => {
  it("un modelo de antes de la fase 7 se lee sin evaluación ni programación", () => {
    const viejo: Partial<ModeloMga> = modeloCoherente();
    delete viejo.evaluacion;
    delete viejo.programacion;
    const leido = modeloMgaSchema.parse(viejo);
    expect(leido.evaluacion).toEqual({ metodo: null, anioInicio: null, horizonteAnios: null, parametros: null });
    expect(leido.programacion).toEqual({ metasPorVigencia: [], fuentes: [], focalizacion: [] });
  });

  it("volver a armar conserva la evaluación y la programación, sin metas de indicadores que ya no están", () => {
    const fuentes: FuentesArmado = { proyecto: { municipios: ["Mistrató"] }, idea: null, formulacion: null, presupuesto: null };
    const anterior = armarModelo(fuentes, null, AHORA);
    anterior.evaluacion = { metodo: "costo_beneficio", anioInicio: 2027, horizonteAnios: 5, parametros: "dnp" };
    anterior.programacion = {
      metasPorVigencia: [{ indicadorId: "ya-no-esta", vigencia: 2027, meta: 1 }],
      fuentes: [{ id: "f1", tipo: "oxi", entidad: "Contribuyente", vigencia: 2027, valor: anterior.identificacion.poblacion.afectada }],
      focalizacion: [],
    };
    const nuevo = armarModelo(fuentes, anterior, AHORA);
    expect(nuevo.evaluacion).toEqual(anterior.evaluacion);
    expect(nuevo.programacion.fuentes).toHaveLength(1);
    expect(nuevo.programacion.metasPorVigencia).toEqual([]);
  });
});
