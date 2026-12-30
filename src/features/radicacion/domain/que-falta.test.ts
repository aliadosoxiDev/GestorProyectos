import { describe, expect, it } from "vitest";
import { financiado, modeloCoherente as coherente } from "@test/fixtures/modelo-mga";
import type { Presupuesto } from "@/db/schema";
import { queFalta, type InsumosQueFalta } from "./que-falta";

/** El modelo coherente, financiado con el total del presupuesto de las pruebas. */
const modeloCoherente = () => financiado(coherente(), presupuesto);

const presupuesto: Presupuesto = {
  componentes: [
    {
      id: "c1",
      nombre: "Dotación",
      partidas: [
        {
          id: "p1",
          concepto: "Pupitre",
          unidad: "unidad",
          valorUnitario: 300_000,
          aplicaIva: true,
          flete: 0,
          cantidad: 40,
          cantidadEstimada: false,
          fuentePrecio: { origen: "expediente", referencia: "Cotización", fecha: null },
          fuenteCantidad: { origen: "expediente", referencia: "Estudio", fecha: null },
        },
      ],
    },
  ],
  gerencia: null,
  interventoria: null,
  polizas: null,
  encargoFiduciario: null,
  porcentajeContingente: 0.05,
  fuenteContingente: null,
};

/** Un proyecto en formulación que pasa todos los controles. */
const enOrden: InsumosQueFalta = {
  estado: "en_formulacion",
  proyecto: { modalidad: "oxi_tradicional", opcion: "convenio", fase: "factibilidad", lineaInversion: "educacion", tipologia: null, departamento: "Risaralda", municipios: ["Mistrató"] },
  formulacion: { estado: "aprobada", edicionesDocumento: 2, pdfDeEdicion: 2, validacion: { edicion: 2, pasa: true } },
  evaluacion: { estado: "aprobada", obligatoriosIncumplidos: [] },
  presupuesto: {
    estado: "listo",
    presupuesto,
    cronograma: { actividades: [{ id: "a1", etapa: "ejecucion", nombre: "Entrega", responsable: "Contratista", inicio: 0, semanas: 8, componenteId: "c1", fuente: null }] },
  },
  costoEstimado: null,
  modelo: modeloCoherente(),
  catalogoDnp: new Map(),
  idea: { estado: "aprobada", validacion: { pasa: true } },
  documentos: 3,
  alcance: { porConfirmar: 0, atrasadas: [] },
};

/** Un proyecto recién creado: sin idea, sin expediente y sin nada armado. */
const nuevo: InsumosQueFalta = {
  ...enOrden,
  estado: "ideacion",
  formulacion: null,
  evaluacion: null,
  presupuesto: null,
  idea: null,
  documentos: 0,
};

describe("el alcance", () => {
  it("un cambio sin confirmar va primero y no deja llegar a declararlo listo", () => {
    expect(codigos({ ...enOrden, alcance: { porConfirmar: 1, atrasadas: [] } })).toEqual(["alcance_por_confirmar"]);
  });

  it("nombra en una sola entrada lo que se hizo con el anterior, en orden", () => {
    const [pendiente, ...resto] = queFalta({ ...enOrden, alcance: { porConfirmar: 0, atrasadas: ["presupuesto", "evaluacion"] } }).pendientes;
    expect(resto).toEqual([]);
    expect(pendiente).toMatchObject({ codigo: "alcance_anterior", etapa: "estructuracion" });
    expect(pendiente.detalle).toContain("Presupuesto y cronograma, Evaluación de requisitos");
    expect(pendiente.detalle).toContain("sedes que ya salieron");
  });

  it("la idea vieja se rehace antes de aprobarla, y una nueva se aprueba antes de rehacer lo demás", () => {
    const porAprobar = { ...enOrden, idea: { estado: "esperando_revision" as const, validacion: { pasa: true } } };
    expect(codigos({ ...porAprobar, alcance: { porConfirmar: 0, atrasadas: ["idea", "mga"] } })).toEqual(["alcance_anterior", "idea"]);
    expect(codigos({ ...porAprobar, alcance: { porConfirmar: 0, atrasadas: ["mga"] } })).toEqual(["idea", "alcance_anterior"]);
  });

  it("con el proyecto listo no pide nada", () => {
    expect(codigos({ ...enOrden, estado: "listo", alcance: { porConfirmar: 1, atrasadas: ["documento"] } })).toEqual([]);
  });
});

const codigos = (insumos: InsumosQueFalta) => queFalta(insumos).pendientes.map((p) => p.codigo);

describe("queFalta", () => {
  it("un proyecto nuevo tiene todo pendiente, en el orden de las etapas", () => {
    const { pendientes, nota } = queFalta(nuevo);
    expect(nota).toBeNull();
    expect(pendientes.map((p) => [p.etapa, p.codigo])).toEqual([
      ["ideacion", "idea"],
      ["estructuracion", "expediente"],
      ["estructuracion", "presupuesto"],
      ["estructuracion", "requisitos"],
      ["formulacion", "documento_tecnico"],
    ]);
    expect(pendientes[0].pedido).toBe("Arma la idea del proyecto con lo que hay en el expediente.");
    for (const p of pendientes) expect(p.resuelve).toBeTruthy();
  });

  it("con todo en orden en formulación, lo que falta es que una persona lo declare listo", () => {
    const { pendientes } = queFalta(enOrden);
    expect(pendientes).toHaveLength(1);
    expect(pendientes[0]).toMatchObject({ codigo: "declarar_listo", etapa: "radicacion", pedido: null });
  });

  it("después de declararlo listo no queda nada en manos del gestor", () => {
    for (const estado of ["listo", "radicado", "aprobado", "rechazado"] as const) {
      const { pendientes, nota } = queFalta({ ...nuevo, estado });
      expect(pendientes).toEqual([]);
      expect(nota).toBeTruthy();
    }
  });

  it("la idea en revisión pide aprobarla o, con observaciones graves, resolverlas con Hugo", () => {
    const enRevision = (pasa: boolean) => queFalta({ ...enOrden, estado: "ideacion", idea: { estado: "esperando_revision", validacion: { pasa } } }).pendientes[0];
    expect(enRevision(true)).toMatchObject({ codigo: "idea", detalle: "Falta que una persona apruebe la idea.", pedido: null });
    expect(enRevision(false)).toMatchObject({ codigo: "idea", detalle: "El validador dejó observaciones graves en la idea." });
    expect(enRevision(false).pedido).toContain("observaciones graves");
  });

  it("mientras Hugo trabaja o espera respuestas no hay nada que pedirle", () => {
    for (const estado of ["pendiente", "investigando", "ideando", "validando", "esperando_respuestas"] as const) {
      const [idea] = queFalta({ ...nuevo, idea: { estado, validacion: null } }).pendientes;
      expect(idea.codigo).toBe("idea");
      expect(idea.pedido).toBeNull();
    }
  });

  it("toma el detalle de los controles de radicación que no pasan", () => {
    const { pendientes } = queFalta({ ...enOrden, formulacion: { ...enOrden.formulacion!, validacion: { edicion: 2, pasa: false } } });
    expect(codigos({ ...enOrden, formulacion: { ...enOrden.formulacion!, validacion: { edicion: 2, pasa: false } } })).toEqual(["documento_tecnico"]);
    expect(pendientes[0]).toMatchObject({ etapa: "formulacion", detalle: "El validador dejó observaciones graves en el documento técnico." });
    expect(pendientes[0].resuelve).toContain("editarCapitulo");
  });
});
