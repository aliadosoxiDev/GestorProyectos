import { describe, expect, it } from "vitest";
import type { ActividadCronograma, Cronograma, FuenteCifra, Presupuesto } from "@/db/schema";
import { conservarCronogramaDelEquipo } from "@/features/presupuesto/domain/conservar-ediciones";
import { completarMeses, cronogramaDePropuesta, extenderContratos, type PropuestaCronograma } from "./propuesta-cronograma";
import { cronogramaSchema } from "../schemas";

const FECHA = "2026-12-12";
const paula: FuenteCifra = { origen: "equipo", referencia: "paula@aliadosoxi.example", fecha: "2026-12-10" };

const presupuesto: Presupuesto = {
  componentes: [{ id: "c1", nombre: "Dotación", partidas: [] }],
  gerencia: {
    integrantes: [
      { id: "g1", rol: "Gerente", perfil: "", dedicacion: 1, valorMensual: 1000, meses: null, fuente: null },
      { id: "g2", rol: "Apoyo", perfil: "", dedicacion: 1, valorMensual: 1000, meses: 3, fuente: null },
    ],
    factorMultiplicador: 1,
    logisticos: { concepto: "", valorUnitario: null, cantidad: null },
    porcentajeAdministracion: null,
    porcentajeUtilidad: null,
    fuente: null,
  },
  interventoria: null,
  polizas: null,
  encargoFiduciario: { valorMensual: 100, meses: null, fuente: null },
  porcentajeContingente: 0.05,
  fuenteContingente: null,
};

const propuesta = (actividades: Partial<PropuestaCronograma["actividades"][number]>[]): PropuestaCronograma => ({
  actividades: actividades.map((a) => ({
    id: null,
    etapa: "ejecucion",
    nombre: "Entrega de portátiles",
    responsable: "Proveedor",
    mesInicio: 5,
    semanaInicio: 1,
    semanas: 8,
    componenteId: "c1",
    referencia: null,
    ...a,
  })),
  observaciones: [],
});

function generador() {
  let n = 0;
  return () => `a${++n}`;
}

describe("cronogramaDePropuesta", () => {
  it("pasa mes y semana a la semana de la plantilla y solo enlaza componentes que existen", () => {
    const c = cronogramaDePropuesta(
      propuesta([
        { etapa: "preparacion", nombre: "Contrato de fiducia", mesInicio: 0, semanaInicio: 1, semanas: 3, componenteId: "c1" },
        { mesInicio: 5, semanaInicio: 3, semanas: 0.4 },
        { componenteId: "c9", semanaInicio: 7, referencia: "Cronograma recibido.xlsx, fila 12" },
      ]),
      { anterior: null, presupuesto, documentos: ["Cronograma recibido.xlsx"], fecha: FECHA, nuevoId: generador() },
    );
    expect(c.actividades.map((a) => [a.inicio, a.semanas, a.componenteId])).toEqual([
      [0, 3, null],
      [22, 1, "c1"],
      [23, 8, null],
    ]);
    expect(c.actividades[2].fuente?.origen).toBe("expediente");
    expect(c.actividades[0].fuente).toEqual({ origen: "calculado", referencia: null, fecha: FECHA });
    expect(cronogramaSchema.safeParse(c).success).toBe(true);
  });
});

describe("extenderContratos", () => {
  it("alarga hasta el cierre el contrato de gerencia y el de interventoría que propuso Hugo, no los del expediente", () => {
    const c = cronogramaDePropuesta(
      propuesta([
        { etapa: "gerencia", nombre: "Selección de la gerencia", mesInicio: 0, semanas: 2, componenteId: null },
        { etapa: "gerencia", nombre: "Inicio contrato gerencia", mesInicio: 1, semanas: 10, componenteId: null },
        { etapa: "interventoria", nombre: "Acompañamiento", mesInicio: 2, semanas: 8, componenteId: null, referencia: "Cronograma recibido.xlsx" },
        { etapa: "cierre", nombre: "Certificado DIAN", mesInicio: 11, semanas: 1, componenteId: null },
      ]),
      { anterior: null, presupuesto, documentos: ["Cronograma recibido.xlsx"], fecha: FECHA, nuevoId: generador() },
    );
    expect(c.actividades.map((a) => [a.nombre, a.inicio, a.semanas])).toEqual([
      ["Selección de la gerencia", 0, 2],
      ["Inicio contrato gerencia", 4, 41],
      ["Acompañamiento", 8, 8],
      ["Certificado DIAN", 44, 1],
    ]);
    expect(extenderContratos(c)).toEqual(c);
  });
});

describe("completarMeses", () => {
  it("llena con el cronograma los meses que nadie fijó y deja los demás", () => {
    const cronograma = cronogramaDePropuesta(
      propuesta([
        { etapa: "preparacion", mesInicio: 0, semanas: 4, componenteId: null },
        { etapa: "gerencia", mesInicio: 1, semanas: 40, componenteId: null },
        { mesInicio: 4, semanas: 24 },
        { etapa: "cierre", mesInicio: 12, semanas: 6, componenteId: null },
      ]),
      { anterior: null, presupuesto, documentos: [], fecha: FECHA, nuevoId: generador() },
    );
    const r = completarMeses(presupuesto, cronograma);
    // El contrato de gerencia se alarga hasta el cierre: de la semana 4 a la 54.
    expect(r.gerencia?.integrantes.map((i) => i.meses)).toEqual([13, 3]);
    // El proyecto va de la semana 0 a la 54: 14 meses empezados.
    expect(r.encargoFiduciario?.meses).toBe(14);
  });
});

describe("conservarCronogramaDelEquipo", () => {
  const actividad = (datos: Partial<ActividadCronograma>): ActividadCronograma => ({
    id: "a1",
    etapa: "ejecucion",
    nombre: "Entrega",
    responsable: "Proveedor",
    inicio: 20,
    semanas: 8,
    componenteId: "c1",
    fuente: null,
    ...datos,
  });

  it("deja lo que editó el equipo en su lugar o al final de su sección", () => {
    const anterior: Cronograma = {
      actividades: [actividad({ id: "a1", semanas: 12, fuente: paula }), actividad({ id: "a2", etapa: "cierre", nombre: "Acta", fuente: paula })],
    };
    const nuevo: Cronograma = {
      actividades: [actividad({ id: "a1" }), actividad({ id: "a3", etapa: "cierre", nombre: "Liquidación" }), actividad({ id: "a4", etapa: "cierre", nombre: "Certificado DIAN" })],
    };
    const r = conservarCronogramaDelEquipo(anterior, nuevo);
    expect(r.actividades.map((a) => [a.id, a.semanas])).toEqual([
      ["a1", 12],
      ["a3", 8],
      ["a4", 8],
      ["a2", 8],
    ]);
    expect(conservarCronogramaDelEquipo({ actividades: [actividad({})] }, nuevo)).toEqual(nuevo);
  });
});
