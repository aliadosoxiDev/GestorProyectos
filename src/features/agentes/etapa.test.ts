import { describe, expect, it } from "vitest";
import { resumenEstructuracion, resumenFormulacion } from "./etapa";

const evaluacion = (estado: "en_curso" | "esperando_revision" | "aprobada" | "fallida") => ({
  id: "e1",
  estado,
  resultados: [{ veredicto: "cumple" as const }, { veredicto: "parcial" as const }],
  riesgos: [{}],
});

describe("resumenEstructuracion", () => {
  const base = { presupuesto: "listo" as const, tieneDocumentos: true, desactualizada: false, editable: true };

  it("con la evaluación en revisión deja decidir y resume el resultado", () => {
    const r = resumenEstructuracion({ ...base, evaluacion: evaluacion("esperando_revision") });
    expect(r.revision).toEqual({ tipo: "evaluacion", id: "e1", bloqueo: null, resumen: "1 de 2 requisitos cumplen, con 1 riesgo." });
    expect(r.trabajando).toBe(false);
  });

  it("mientras evalúa o arma, la etapa está trabajando y no se decide", () => {
    const r = resumenEstructuracion({ ...base, presupuesto: "armando", evaluacion: evaluacion("en_curso") });
    expect(r.texto).toBe("Hugo está evaluando el expediente contra los requisitos y armando el presupuesto y el cronograma.");
    expect(r.trabajando).toBe(true);
    expect(r.revision).toBeNull();
  });

  it("propone armar y evaluar cuando falta, y nada fuera de la etapa", () => {
    const r = resumenEstructuracion({ ...base, presupuesto: null, evaluacion: undefined });
    expect(r.atajos.map((a) => a.etiqueta)).toEqual(["Arma el presupuesto", "Evalúa el expediente"]);
    expect(resumenEstructuracion({ ...base, editable: false, evaluacion: evaluacion("esperando_revision") })).toMatchObject({ revision: null, atajos: [] });
  });

  it("sin documentos solo orienta qué subir", () => {
    const r = resumenEstructuracion({ ...base, tieneDocumentos: false, presupuesto: null, evaluacion: undefined });
    expect(r.atajos).toHaveLength(1);
  });
});

describe("resumenFormulacion", () => {
  const ahora = new Date();
  const formulacion = (estado: "redactando" | "esperando_revision" | "aprobada" | "fallida", updatedAt = ahora) => ({
    id: "f1",
    estado,
    updatedAt,
    rondas: 1,
    validacion: { pasa: false },
    edicionesDocumento: 0,
    pdfDeEdicion: 0,
    errorPdf: null as string | null,
  });

  it("en revisión deja aprobar el documento con dictamen favorable", () => {
    const r = resumenFormulacion({ formulacion: { ...formulacion("esperando_revision"), edicionesDocumento: 3, pdfDeEdicion: 3, validacion: { pasa: true, edicion: 3 } }, editable: true });
    expect(r.revision).toEqual({ tipo: "formulacion", id: "f1", edicion: 3, resumen: "El validador dio el documento por bueno.", bloqueo: null });
  });

  it("con dictamen desfavorable muestra la revisión pero no deja aprobar", () => {
    const r = resumenFormulacion({ formulacion: { ...formulacion("esperando_revision"), edicionesDocumento: 3, pdfDeEdicion: 3, validacion: { pasa: false, edicion: 3 } }, editable: true });
    expect(r.revision).toMatchObject({ tipo: "formulacion", resumen: "El validador dejó observaciones graves." });
    expect(r.revision?.bloqueo?.motivo).toContain("no se aprueba");
  });

  it("oculta el dictamen anterior incluso si el PDF ya se recompiló", () => {
    const anterior = { ...formulacion("esperando_revision"), edicionesDocumento: 1, validacion: { pasa: true } };
    const r = resumenFormulacion({ formulacion: { ...anterior, pdfDeEdicion: 1 }, editable: true });
    expect(r).toMatchObject({ revision: null, trabajando: false });
    expect(r.texto).toContain("Falta validar");
    expect(resumenFormulacion({ formulacion: anterior, editable: true })).toMatchObject({ revision: null, trabajando: true });
  });

  it("no deja aprobar mientras el PDF se vuelve a armar con un cambio de Hugo", () => {
    const r = resumenFormulacion({ formulacion: { ...formulacion("esperando_revision"), edicionesDocumento: 2, pdfDeEdicion: 1, validacion: { pasa: true, edicion: 2 } }, editable: true });
    expect(r).toMatchObject({ revision: null, trabajando: true });
    expect(r.texto).toContain("se está volviendo a armar");
  });

  it("si el PDF no se pudo volver a armar, lo dice y sigue sin dejar aprobar", () => {
    const r = resumenFormulacion({
      formulacion: { ...formulacion("esperando_revision"), edicionesDocumento: 1, errorPdf: "El PDF no compiló con el cambio." },
      editable: true,
    });
    expect(r).toMatchObject({ revision: null, trabajando: false });
    expect(r.texto).toContain("El PDF no compiló con el cambio.");
  });

  it("mientras redacta dice en qué paso va", () => {
    const r = resumenFormulacion({ formulacion: formulacion("redactando"), editable: true });
    expect(r).toMatchObject({ trabajando: true, texto: "Hugo redacta el documento técnico por capítulos." });
  });

  it("una redacción detenida hace más de una hora se puede volver a pedir", () => {
    const r = resumenFormulacion({ formulacion: formulacion("redactando", new Date(Date.now() - 2 * 60 * 60 * 1000)), editable: true });
    expect(r.trabajando).toBe(false);
    expect(r.atajos[0].etiqueta).toBe("Vuelve a redactar");
  });

  it("sin documento propone redactarlo", () => {
    expect(resumenFormulacion({ formulacion: undefined, editable: true }).atajos[0].etiqueta).toBe("Redacta el documento");
  });
});
