import { describe, expect, it } from "vitest";
import type { Presupuesto } from "@/db/schema";
import { PEDIDO_ESTIMADOS } from "@/features/presupuesto/domain/estimados";
import { motivoParaNoDeclararListo, revisarRadicacion, type InsumosRadicacion } from "./controles";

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

const enOrden: InsumosRadicacion = {
  proyecto: { modalidad: "oxi_tradicional", opcion: "convenio", fase: "factibilidad", lineaInversion: "educacion", departamento: "Risaralda", municipios: ["Mistrató"] },
  formulacion: { estado: "aprobada", edicionesDocumento: 2, pdfDeEdicion: 2, validacion: { edicion: 2, pasa: true } },
  evaluacion: { estado: "aprobada", obligatoriosIncumplidos: [] },
  presupuesto: {
    estado: "listo",
    presupuesto,
    cronograma: { actividades: [{ id: "a1", etapa: "ejecucion", nombre: "Entrega", responsable: "Contratista", inicio: 0, semanas: 8, componenteId: "c1", fuente: null }] },
  },
  costoEstimado: null,
  modelo: null,
  catalogoDnp: new Map(),
};

const codigos = (insumos: InsumosRadicacion) => revisarRadicacion(insumos).bloqueos.map((b) => b.codigo);

describe("revisarRadicacion", () => {
  it("sin bloqueos cuando el documento, los requisitos y el presupuesto están en orden", () => {
    const revision = revisarRadicacion(enOrden);
    expect(revision.controles.map((c) => c.codigo)).toEqual(["elegibilidad", "documento_tecnico", "requisitos", "presupuesto", "modelo_mga"]);
    expect(revision.bloqueos).toEqual([]);
    expect(motivoParaNoDeclararListo(revision)).toBeNull();
  });

  it("bloquea un documento aprobado con dictamen desfavorable", () => {
    const insumos = { ...enOrden, formulacion: { ...enOrden.formulacion!, validacion: { edicion: 2, pasa: false } } };
    expect(codigos(insumos)).toEqual(["documento_tecnico"]);
    expect(revisarRadicacion(insumos).bloqueos[0].detalle).toContain("observaciones graves");
  });

  it("bloquea sin documento, sin aprobar o con un dictamen de otra edición", () => {
    expect(codigos({ ...enOrden, formulacion: null })).toEqual(["documento_tecnico"]);
    expect(codigos({ ...enOrden, formulacion: { ...enOrden.formulacion!, estado: "esperando_revision" } })).toEqual(["documento_tecnico"]);
    expect(codigos({ ...enOrden, formulacion: { ...enOrden.formulacion!, validacion: { edicion: 1, pasa: true } } })).toEqual(["documento_tecnico"]);
    expect(codigos({ ...enOrden, formulacion: { ...enOrden.formulacion!, pdfDeEdicion: 1 } })).toEqual(["documento_tecnico"]);
  });

  it("bloquea sin revisión de requisitos aprobada o con obligatorios que no cumplen", () => {
    expect(codigos({ ...enOrden, evaluacion: null })).toEqual(["requisitos"]);
    expect(codigos({ ...enOrden, evaluacion: { estado: "rechazada", obligatoriosIncumplidos: [] } })).toEqual(["requisitos"]);
    const incumplidos = ["OXIR-02 Localización", "OXIR-03 Afectación", "OXIR-05 Matriz", "OXIR-07 Documento"];
    const revision = revisarRadicacion({ ...enOrden, evaluacion: { estado: "aprobada", obligatoriosIncumplidos: incumplidos } });
    expect(revision.bloqueos[0].detalle).toBe("4 requisitos obligatorios no cumplen: OXIR-02 Localización, OXIR-03 Afectación, OXIR-05 Matriz y otros.");
  });

  it("bloquea un presupuesto que falta, se está armando o tiene partidas sin precio", () => {
    expect(codigos({ ...enOrden, presupuesto: null })).toEqual(["presupuesto"]);
    expect(codigos({ ...enOrden, presupuesto: { ...enOrden.presupuesto!, estado: "armando" } })).toEqual(["presupuesto"]);
    const sinPrecio: Presupuesto = {
      ...presupuesto,
      componentes: [{ ...presupuesto.componentes[0], partidas: [{ ...presupuesto.componentes[0].partidas[0], valorUnitario: null }] }],
    };
    const revision = revisarRadicacion({ ...enOrden, presupuesto: { ...enOrden.presupuesto!, presupuesto: sinPrecio } });
    expect(revision.bloqueos.map((b) => b.codigo)).toEqual(["presupuesto"]);
    expect(revision.bloqueos[0].detalle).toContain("Falta el valor unitario de \"Pupitre\"");
  });

  it("el motivo junta los controles que no pasan", () => {
    const motivo = motivoParaNoDeclararListo(revisarRadicacion({ ...enOrden, formulacion: null, presupuesto: null }));
    expect(motivo).toBe("No pasa 2 controles de radicación. Hugo no ha redactado el documento técnico. El proyecto no tiene presupuesto.");
  });

  it("cada control que no pasa dice quién lo resuelve y, si Hugo puede, qué pedirle", () => {
    const sinNada = revisarRadicacion({ ...enOrden, formulacion: null, evaluacion: null, presupuesto: null });
    for (const b of sinNada.bloqueos) {
      expect(b.resuelve).toBeTruthy();
      expect(b.pedido).toBeTruthy();
    }
    // Lo que solo hace una persona no lleva pedido para Hugo.
    const sinAprobar = revisarRadicacion({ ...enOrden, formulacion: { ...enOrden.formulacion!, estado: "esperando_revision" } });
    expect(sinAprobar.bloqueos[0]).toMatchObject({ detalle: "Falta que una persona apruebe el documento técnico." });
    expect(sinAprobar.bloqueos[0].pedido).toBeUndefined();
  });

  it("distingue una revisión de requisitos en curso, fallida o con obligatorios pendientes", () => {
    const detalle = (evaluacion: InsumosRadicacion["evaluacion"]) => revisarRadicacion({ ...enOrden, evaluacion }).bloqueos[0];
    expect(detalle({ estado: "en_curso", obligatoriosIncumplidos: [] })).toMatchObject({ detalle: "Hugo está evaluando el expediente contra los requisitos." });
    expect(detalle({ estado: "fallida", obligatoriosIncumplidos: [] }).pedido).toBe("Vuelve a evaluar el expediente contra los requisitos.");
    // En revisión, lo que no cumple pesa más que la aprobación que falta.
    expect(detalle({ estado: "esperando_revision", obligatoriosIncumplidos: ["OXIR-02 Localización"] }).pedido).toBe(
      "¿Qué falta para que cumpla el requisito obligatorio OXIR-02 Localización, y quién debe conseguirlo?",
    );
    expect(detalle({ estado: "esperando_revision", obligatoriosIncumplidos: [] }).pedido).toBeUndefined();
  });

  it("con solo cifras estimadas pendientes, el pedido es que Hugo explique de dónde salen", () => {
    const estimado: Presupuesto = {
      ...presupuesto,
      componentes: [
        {
          ...presupuesto.componentes[0],
          partidas: [{ ...presupuesto.componentes[0].partidas[0], fuentePrecio: { origen: "estimado", referencia: "SECOP", fecha: null } }],
        },
      ],
    };
    const [bloqueo] = revisarRadicacion({ ...enOrden, presupuesto: { ...enOrden.presupuesto!, presupuesto: estimado } }).bloqueos;
    expect(bloqueo.codigo).toBe("presupuesto");
    expect(bloqueo.pedido).toBe(PEDIDO_ESTIMADOS);
  });

  it("bloquea una línea que el régimen no admite o un municipio de otro departamento", () => {
    const linea = revisarRadicacion({ ...enOrden, proyecto: { ...enOrden.proyecto, modalidad: "oxi_reconstruccion", lineaInversion: "cultura" } });
    expect(linea.bloqueos.map((b) => b.codigo)).toEqual(["elegibilidad"]);
    const municipio = revisarRadicacion({ ...enOrden, proyecto: { ...enOrden.proyecto, municipios: ["Medellín"] } });
    expect(municipio.bloqueos[0].detalle).toContain("Medellín");
  });

  it("lo que el código no puede decidir del territorio no bloquea, pero se dice", () => {
    const revision = revisarRadicacion({ ...enOrden, proyecto: { ...enOrden.proyecto, modalidad: "oxi_reconstruccion" } });
    expect(revision.bloqueos).toEqual([]);
    expect(revision.controles[0].detalle).toContain("UNGRD");
  });

  it("el modelo MGA sin armar o con observaciones graves avisa sin bloquear", () => {
    const sinModelo = revisarRadicacion(enOrden).controles.find((c) => c.codigo === "modelo_mga")!;
    expect(sinModelo).toMatchObject({ cumple: false, aviso: true });
    expect(sinModelo.detalle).toContain("no impide");
  });
});
