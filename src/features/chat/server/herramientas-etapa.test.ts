import { describe, expect, it } from "vitest";
import { leerPropuestaAccion } from "../acciones-etapa";
import { normalizarPropuestaEtapa } from "./herramientas-etapa";

describe("normalizarPropuestaEtapa", () => {
  it("convierte llenar_formatos en aprobar_ideacion cuando la idea espera revisión", () => {
    const propuesta = normalizarPropuestaEtapa(
      {
        accion: "llenar_formatos",
        titulo: "Generar formatos ART",
        resumen: "Llena los formatos Word y Excel.",
        indicaciones: "Generar todo",
      },
      {
        estadoProyecto: "ideacion",
        tieneDocumentos: false,
        estadoIdeacion: "esperando_revision",
        estadoEvaluacion: null,
        estadoFormulacion: null,
      },
    );

    expect(propuesta.accion).toBe("aprobar_ideacion");
    expect(propuesta.etiquetaBoton).toBe("Ir a aprobar en Agente ideador");
    expect(propuesta.indicaciones).toBeNull();
    expect(propuesta.llevaIndicaciones).toBe(false);
    expect(leerPropuestaAccion(propuesta)).toEqual(propuesta);
  });

  it("convierte idear en ajustar_ideacion cuando hay revisión pendiente e indicaciones", () => {
    const propuesta = normalizarPropuestaEtapa(
      {
        accion: "idear",
        titulo: "Enfocar en zona rural",
        resumen: "Ajusta la propuesta hacia veredas del municipio.",
        indicaciones: "Priorizar veredas rurales y componente de dotación.",
      },
      {
        estadoProyecto: "ideacion",
        tieneDocumentos: false,
        estadoIdeacion: "esperando_revision",
        estadoEvaluacion: null,
        estadoFormulacion: null,
      },
    );

    expect(propuesta.accion).toBe("ajustar_ideacion");
    expect(propuesta.etiquetaBoton).toBe("Llevar ajustes al Agente ideador");
    expect(propuesta.indicaciones).toBe("Priorizar veredas rurales y componente de dotación.");
    expect(propuesta.llevaIndicaciones).toBe(true);
  });

  it("convierte ajustar_ideacion en idear cuando todavía no existe ideación", () => {
    const propuesta = normalizarPropuestaEtapa(
      {
        accion: "ajustar_ideacion",
        titulo: "Iniciar ideación rural",
        resumen: "Crea el perfil inicial con enfoque rural.",
        indicaciones: "Enfocar en zona rural.",
      },
      {
        estadoProyecto: "ideacion",
        tieneDocumentos: false,
        estadoIdeacion: null,
        estadoEvaluacion: null,
        estadoFormulacion: null,
      },
    );

    expect(propuesta.accion).toBe("idear");
    expect(propuesta.etiquetaBoton).toBe("Preparar en Agente ideador");
    expect(propuesta.llevaIndicaciones).toBe(true);
  });

  it("convierte redactar_formulacion en ajustar_formulacion si el documento espera revisión", () => {
    const propuesta = normalizarPropuestaEtapa(
      {
        accion: "redactar_formulacion",
        titulo: "Corregir presupuesto",
        resumen: "Actualiza los valores del capítulo financiero.",
        indicaciones: "Ajustar el valor de interventoría según el estudio.",
      },
      {
        estadoProyecto: "en_formulacion",
        tieneDocumentos: true,
        estadoIdeacion: "aprobada",
        estadoEvaluacion: "aprobada",
        estadoFormulacion: "esperando_revision",
      },
    );

    expect(propuesta.accion).toBe("ajustar_formulacion");
    expect(propuesta.etiquetaBoton).toBe("Llevar ajustes al Agente formulador");
    expect(propuesta.llevaIndicaciones).toBe(true);
  });
});
