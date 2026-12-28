import { describe, expect, it } from "vitest";
import { financiado, modeloCoherente as coherente } from "@test/fixtures/modelo-mga";
import type { Presupuesto } from "@/db/schema";
import { coberturaOxiR } from "./cobertura-oxi-r";
import { EVENTO_OXI_R } from "@/features/mga/domain/evento-oxi-r";
import { PEDIDO_ESTIMADOS } from "@/features/presupuesto/domain/estimados";
import { motivoParaNoDeclararListo, PEDIDO_COHERENCIA, PEDIDO_EVALUACION, PEDIDO_RESPALDO, revisarRadicacion, type InsumosRadicacion, type RequisitoIncumplido } from "./controles";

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

/** Un obligatorio que no cumple, de los que sube el equipo al expediente. */
const incumplido = (texto: string, extra: Partial<RequisitoIncumplido> = {}): RequisitoIncumplido => {
  const [codigo, ...nombre] = texto.split(" ");
  return {
    requisitoId: `id-${codigo}`,
    codigo,
    nombre: nombre.join(" "),
    exigibleDesde: "estructuracion",
    verificaCon: "expediente",
    responsable: null,
    exceptuable: false,
    excepcion: null,
    ...extra,
  };
};

const enOrden: InsumosRadicacion = {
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
};

const codigos = (insumos: InsumosRadicacion) => revisarRadicacion(insumos).bloqueos.map((b) => b.codigo);

describe("revisarRadicacion", () => {
  it("sin bloqueos cuando el documento, los requisitos y el presupuesto están en orden", () => {
    const revision = revisarRadicacion(enOrden);
    expect(revision.controles.map((c) => c.codigo)).toEqual(["elegibilidad", "documento_tecnico", "requisitos", "presupuesto", "modelo_mga", "datos_respaldados", "evaluacion"]);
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
    const incumplidos = ["OXIR-02 Localización", "OXIR-03 Afectación", "OXIR-05 Matriz", "OXIR-07 Documento"].map((t) => incumplido(t));
    const revision = revisarRadicacion({ ...enOrden, evaluacion: { estado: "aprobada", obligatoriosIncumplidos: incumplidos } });
    expect(revision.bloqueos[0].detalle).toBe("4 requisitos obligatorios no cumplen: OXIR-02 Localización, OXIR-03 Afectación, OXIR-05 Matriz y otros.");
  });

  it("una excepción interna solo levanta el bloqueo de un requisito que la admite", () => {
    const excepcion = { id: "e1", motivo: "La entidad lo entrega con la radicación" };
    const conExcepcion = (exceptuable: boolean) =>
      revisarRadicacion({ ...enOrden, evaluacion: { estado: "aprobada", obligatoriosIncumplidos: [incumplido("ORD-13 Sostenibilidad", { exceptuable, excepcion })] } });
    const admitida = conExcepcion(true);
    expect(admitida.bloqueos).toEqual([]);
    const requisitos = admitida.controles.find((c) => c.codigo === "requisitos")!;
    expect(requisitos.detalle).toContain("Con excepción interna: ORD-13 (La entidad lo entrega con la radicación).");
    expect(requisitos.excepciones?.vigentes).toEqual([{ id: "e1", codigo: "ORD-13", nombre: "Sostenibilidad", motivo: excepcion.motivo }]);
    // Lo obligatorio por la norma no se exceptúa, aunque haya quedado una excepción registrada.
    expect(conExcepcion(false).bloqueos.map((b) => b.codigo)).toEqual(["requisitos"]);
  });

  it("dice quién expide lo que falta y desde qué etapa se resuelve", () => {
    const revision = revisarRadicacion({
      ...enOrden,
      evaluacion: {
        estado: "aprobada",
        obligatoriosIncumplidos: [
          incumplido("ORD-12 Certificado de planeación", { verificaCon: "tercero", responsable: "Secretaría de Planeación", exigibleDesde: "radicacion" }),
          incumplido("ORD-13 Sostenibilidad", { verificaCon: "tercero", responsable: "Alcaldía", exigibleDesde: "radicacion", exceptuable: true }),
        ],
      },
    });
    const [bloqueo] = revision.bloqueos;
    expect(bloqueo.resuelve).toContain("ORD-12, ORD-13 los expiden Secretaría de Planeación, Alcaldía: el equipo los pide y los sube al expediente.");
    expect(bloqueo.resuelve).toContain("ORD-13 admite una excepción interna justificada.");
    expect(bloqueo.desde).toBe("radicacion");
    expect(bloqueo.excepciones?.candidatos).toEqual([{ requisitoId: "id-ORD-13", codigo: "ORD-13", nombre: "Sostenibilidad" }]);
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
    expect(detalle({ estado: "esperando_revision", obligatoriosIncumplidos: [incumplido("OXIR-02 Localización")] }).pedido).toBe(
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
    expect(linea.bloqueos.map((b) => b.codigo)).toEqual(["elegibilidad", "afectaciones"]);
    const municipio = revisarRadicacion({ ...enOrden, proyecto: { ...enOrden.proyecto, municipios: ["Medellín"] } });
    expect(municipio.bloqueos[0].detalle).toContain("Medellín");
  });

  it("en la ordinaria, un municipio por sustentar no bloquea, pero se dice", () => {
    const revision = revisarRadicacion({ ...enOrden, proyecto: { ...enOrden.proyecto, municipios: ["Dosquebradas"] } });
    expect(revision.controles[0]).toMatchObject({ codigo: "elegibilidad", cumple: true });
    expect(revision.controles[0].detalle).toContain("Queda por sustentar");
  });

  it("en Reconstrucción bloquea mientras falte el soporte de los municipios", () => {
    const revision = revisarRadicacion({ ...enOrden, proyecto: { ...enOrden.proyecto, modalidad: "oxi_reconstruccion" } });
    expect(revision.bloqueos.map(b => b.codigo)).toEqual(["elegibilidad", "afectaciones"]);
    expect(revision.controles[0]).toMatchObject({ desde: "estructuracion", detalle: expect.stringContaining("UNGRD") });
  });

  it("bloquea sin modelo MGA o con observaciones graves de coherencia", () => {
    expect(codigos({ ...enOrden, modelo: null })).toEqual(["modelo_mga", "datos_respaldados", "evaluacion"]);
    const modelo = modeloCoherente();
    modelo.identificacion.objetivosEspecificos[0].causaIds = [];
    const [bloqueo] = revisarRadicacion({ ...enOrden, modelo }).bloqueos;
    expect(bloqueo).toMatchObject({ codigo: "modelo_mga", pedido: PEDIDO_COHERENCIA });
    expect(bloqueo.detalle).toContain("Sin reposición desde 2010");
  });

  it("bloquea cifras clave que faltan o que Hugo propuso sin respaldo", () => {
    const modelo = modeloCoherente();
    modelo.sitios[0].beneficiarios = { ...modelo.sitios[0].beneficiarios, respaldo: { tipo: "sin_respaldo", nota: "Estimado" } };
    modelo.preparacion.productos[0].indicadores[0].meta = { ...modelo.preparacion.productos[0].indicadores[0].meta, valor: null };
    const [bloqueo] = revisarRadicacion({ ...enOrden, modelo }).bloqueos;
    expect(bloqueo).toMatchObject({ codigo: "datos_respaldados", pedido: PEDIDO_RESPALDO });
    expect(bloqueo.detalle).toBe("Falta la meta de «Sedes dotadas». Sin respaldo: los beneficiarios de IE Mistrató.");
  });
});

describe("acreditación OXI-R", () => {
  const soporte = { documentoId: "d", versionId: "v", documento: "Acta", sugerencias: null };
  const cita = { ...soporte, pagina: 1, fragmento: "El sismo dañó la sede" };
  const listado = { ...soporte, pagina: 1, fragmento: "Listado UNGRD: MISTRATO, Risaralda" };
  function caso() {
    const modelo = modeloCoherente();
    modelo.sitios[0].afectacion = { estadoPrevio: "En uso", evento: EVENTO_OXI_R, dano: "Pérdida de pupitres",
      registro: "Acta 1", intervencion: "Reponer", relacion: "Sustitución", acreditadaPor: "ana", acreditadaEn: "2026", evidencias: [cita] };
    modelo.soporteTerritorio = { evidencias: [listado], acreditadoPor: "ana", acreditadoEn: "2026" };
    const p = structuredClone(presupuesto);
    const partida = p.componentes[0].partidas[0];
    partida.distribucion = [{ sitioId: "sitio", cantidad: 40 }];
    const insumos = { ...enOrden, proyecto: { ...enOrden.proyecto, modalidad: "oxi_reconstruccion" as const },
      presupuesto: { ...enOrden.presupuesto!, presupuesto: p }, modelo, soportes: [soporte] };
    return { modelo, p, partida, insumos };
  }
  it("exige vigencia tanto para la acreditación como para las cifras", () => {
    const { modelo, insumos } = caso();
    expect(codigos(insumos)).toEqual([]);
    modelo.identificacion.poblacion.objetivo.respaldo = { tipo: "con_fuente", cita };
    expect(codigos({ ...insumos, soportes: [] })).toEqual(["elegibilidad", "datos_respaldados", "afectaciones"]);
  });
  it("no acredita un daño registrado con otro evento", () => {
    const { modelo, insumos } = caso();
    modelo.sitios[0].afectacion!.evento = "Inundación";
    expect(codigos(insumos)).toEqual(["afectaciones"]);
  });
  it("reconoce el nombre común de un municipio en la cita", () => {
    const { modelo, insumos } = caso();
    modelo.soporteTerritorio!.evidencias = [{ ...listado, fragmento: "Municipios afectados: CALI, Jamundí" }];
    const cali = revisarRadicacion({ ...insumos, proyecto: { ...insumos.proyecto, departamento: "Valle del Cauca", municipios: ["Santiago de Cali"] } });
    expect(cali.controles[0].cumple).toBe(true);
  });
  it("exige que el soporte nombre cada municipio del proyecto", () => {
    const { insumos } = caso();
    const dos = revisarRadicacion({ ...insumos, proyecto: { ...insumos.proyecto, municipios: ["Mistrató", "Pueblo Rico"] } });
    expect(dos.controles[0]).toMatchObject({ cumple: false, detalle: expect.stringContaining("Falta el soporte de Pueblo Rico.") });
  });
  it("prorratea IVA y flete, sin acreditar el resto de un reparto parcial", () => {
    const { modelo, p, partida, insumos } = caso();
    partida.flete = 200;
    partida.distribucion![0].cantidad = 20;
    const r = coberturaOxiR(modelo, p, [soporte]);
    expect(r.acreditado).toBeCloseTo(300000 * 1.19 * 20 + 100);
    expect(r.otros).toBeGreaterThan(0);
    expect(codigos(insumos)).toContain("afectaciones");
  });
  it("separa los montos según la acreditación de cada sitio", () => {
    const { modelo, p, partida } = caso();
    modelo.sitios.push({ ...modelo.sitios[0], id: "otro", nombre: "Otra sede", afectacion: null });
    modelo.preparacion.productos[0].sitioIds.push("otro");
    partida.distribucion = [{ sitioId: "sitio", cantidad: 10 }, { sitioId: "otro", cantidad: 30 }];
    const r = coberturaOxiR(modelo, p, [soporte]);
    expect(r.acreditado).toBe(r.directos / 4);
    expect(r.sinAcreditar).toEqual(["Otra sede"]);
  });
  it.each([[{ sitioId: "sitio", cantidad: 41 }], [{ sitioId: "ajeno", cantidad: 40 }],
    [{ sitioId: "sitio", cantidad: 30 }, { sitioId: "sitio", cantidad: 10 }]])("no acredita repartos inválidos %j", (...filas) => {
    const { modelo, p, partida } = caso();
    partida.distribucion = filas;
    expect(coberturaOxiR(modelo, p, [soporte]).acreditado).toBe(0);
  });
});

describe("evaluación económica y fuentes de financiación", () => {
  const parametros = { codigo: "prueba", nombre: "De prueba", tasaDescuento: 0.09, rpcEstandar: 1, fuente: "Prueba" };
  const control = (insumos: InsumosRadicacion) => revisarRadicacion(insumos).controles.find((c) => c.codigo === "evaluacion")!;

  /** El modelo en orden, evaluado por costo-eficiencia con los parámetros de prueba. */
  const evaluado = () => {
    const m = modeloCoherente();
    m.evaluacion = { metodo: "costo_eficiencia", anioInicio: 2027, horizonteAnios: 10, parametros: "prueba" };
    return m;
  };

  it("sin parámetros del DNP cargados, la evaluación se muestra y no se exige", () => {
    const c = control(enOrden);
    expect(c).toMatchObject({ cumple: false, aviso: true });
    expect(c.detalle).toContain("Las fuentes suman el valor total");
    expect(codigos(enOrden)).toEqual([]);
  });

  it("el piloto avisa y sigue exigiendo el cuadre de financiación", () => {
    const piloto = { ...enOrden, parametrosEvaluacion: [{ ...parametros, piloto: true }] };
    expect(control(piloto)).toMatchObject({ aviso: true, cumple: false });
    expect(codigos(piloto)).toEqual([]);
    expect(codigos({ ...piloto, modelo: coherente() })).toEqual(["evaluacion"]);
  });

  it("bloquea por las fuentes aunque no haya parámetros", () => {
    const sinFuentes = coherente();
    expect(codigos({ ...enOrden, modelo: sinFuentes })).toEqual(["evaluacion"]);
    expect(control({ ...enOrden, modelo: sinFuentes }).detalle).toContain("Faltan las fuentes de financiación");

    const corta = modeloCoherente();
    corta.programacion.fuentes[0].valor.valor = 1000;
    expect(control({ ...enOrden, modelo: corta }).detalle).toMatch(/Las fuentes suman \$\s?1\.000 y el proyecto vale/);
    expect(control({ ...enOrden, modelo: corta }).pedido).toBe(PEDIDO_EVALUACION);
  });

  it("con parámetros cargados exige la evaluación calculada", () => {
    expect(codigos({ ...enOrden, parametrosEvaluacion: [parametros] })).toEqual(["evaluacion"]);
    expect(control({ ...enOrden, parametrosEvaluacion: [parametros] }).detalle).toContain("La evaluación no se calcula: falta el método");

    const c = control({ ...enOrden, modelo: evaluado(), parametrosEvaluacion: [parametros] });
    expect(c.cumple).toBe(true);
    expect(c.detalle).toContain("Evaluación calculada con prueba");
    expect(c.detalle).toContain("por beneficiario");
  });

  it("con parámetros cargados exige que los supuestos del flujo tengan respaldo", () => {
    const m = evaluado();
    m.preparacion.operacion!.costoAnual.respaldo = { tipo: "sin_respaldo", nota: null };
    const c = control({ ...enOrden, modelo: m, parametrosEvaluacion: [parametros] });
    expect(c.cumple).toBe(false);
    expect(c.detalle).toContain("Supuestos sin respaldo: el costo anual de operación y mantenimiento");
  });
});
