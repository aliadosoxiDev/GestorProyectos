import { describe, expect, it } from "vitest";
import type { FuenteIdea } from "@/db/schema";
import type { DocumentoVisor } from "@/features/expediente/types";
import { perfilBase } from "../../../../test/fixtures/perfil-idea";
import {
  citasEnTexto,
  citasFueraDeRango,
  dondeSeCita,
  perfilSinCitas,
  quitarCitas,
  renumerarCitas,
  fraseDeLaFuente,
  resolverFuenteSuelta,
  resolverFuentesIdea,
  segmentosConCitas,
  type ReferenciaCitable,
} from "./citas";

const BIBLIOTECA: ReferenciaCitable[] = [
  {
    id: "anexo-1-requisitos-viabilidad",
    titulo: "Anexo 1. Requisitos generales y específicos para la viabilidad de proyectos",
    archivo: "4. Requisitos generales y especificos para la viabilidad Agos2026.pdf",
  },
  {
    id: "manual-operativo-oxi-r",
    titulo: "Manual Operativo de Obras por Impuestos para la Reconstrucción",
    archivo: "Manual Operativo OXI-R.pdf",
  },
  {
    id: "decreto-1389-2026",
    titulo: "Decreto Legislativo 1389 de 2026",
    archivo: "Decreto 1389 de 2026.pdf",
  },
];

const DOCUMENTOS: DocumentoVisor[] = [
  {
    id: "doc-1",
    nombre: "Diagnostico infraestructura educativa Pereira.pdf",
    mimeType: "application/pdf",
    tamanoBytes: 125_000,
    esReferencia: false,
  },
];

describe("citas de ideación", () => {
  it("resuelve destinos web, del expediente, de la biblioteca y de evidencia", () => {
    const fuentes: FuenteIdea[] = [
      {
        titulo: "Reporte UNGRD sismo Risaralda",
        url: "https://www.ungrd.gov.co/reportes/pereira-2026",
        documento: null,
        aporta: "165 colegios públicos con daños y más del 60% con daños graves.",
      },
      {
        titulo: "Diagnóstico municipal",
        url: null,
        documento: "Diagnostico infraestructura educativa Pereira.pdf",
        aporta: "58.000 estudiantes desescolarizados temporalmente en 140 colegios.",
      },
      {
        titulo: "Anexo 1 Educación",
        url: null,
        documento: "Anexo 1. Requisitos generales y específicos para la viabilidad de proyectos",
        aporta: "Tipología de infraestructura educativa.",
      },
      {
        titulo: "Tabla ZOMAC y PDET",
        url: null,
        documento: "Tabla ZOMAC y PDET (Decreto 1650 de 2017 y Decreto Ley 893 de 2017)",
        aporta: "Pereira no es municipio ZOMAC ni PDET.",
      },
    ];

    const resueltas = resolverFuentesIdea({ fuentes, documentos: DOCUMENTOS, biblioteca: BIBLIOTECA });
    expect(resueltas).toHaveLength(4);
    expect(resueltas[0].destino).toEqual({
      tipo: "web",
      href: "https://www.ungrd.gov.co/reportes/pereira-2026",
      dominio: "ungrd.gov.co",
    });
    expect(resueltas[0].etiqueta).toBe("ungrd.gov.co");
    expect(resueltas[1].destino).toEqual({
      tipo: "expediente",
      documentoIndice: 0,
      nombreArchivo: "Diagnostico infraestructura educativa Pereira.pdf",
    });
    expect(resueltas[2].destino).toEqual({
      tipo: "biblioteca",
      href: "/biblioteca/anexo-1-requisitos-viabilidad",
      nombreArchivo: BIBLIOTECA[0].titulo,
    });
    expect(resueltas[2].etiqueta).toBe("Anexo 1");
    expect(resueltas[3].destino).toEqual({ tipo: "evidencia" });
    expect(resueltas[3].etiqueta).toBe("Tabla ZOMAC y PDET");
  });

  it("no confunde el Anexo 12 con el Anexo 1", () => {
    const [anexo12, anexo1] = resolverFuentesIdea({
      fuentes: [
        { titulo: "Anexo 12", url: null, documento: "Anexo 12. Lineamientos de interventoría", aporta: "Requisitos de interventoría." },
        { titulo: "Anexo 1", url: null, documento: "Anexo 1 Educación", aporta: "Tipología de infraestructura educativa." },
      ],
      biblioteca: BIBLIOTECA,
    });

    expect(anexo12.destino).toEqual({ tipo: "evidencia" });
    expect(anexo12.etiqueta).toMatch(/^Anexo 12\b/);
    expect(anexo1.destino).toMatchObject({ tipo: "biblioteca", href: "/biblioteca/anexo-1-requisitos-viabilidad" });
    expect(anexo1.etiqueta).toBe("Anexo 1");
  });

  it("parsea citas explícitas [1], [1, 2] y une corchetes consecutivos", () => {
    const resueltas = resolverFuentesIdea({
      fuentes: [
        { titulo: "UNGRD", url: "https://ungrd.gov.co/sismo", documento: null, aporta: "165 colegios" },
        { titulo: "Alcaldía", url: "https://pereira.gov.co/edu", documento: null, aporta: "58.000 estudiantes" },
      ],
    });

    const texto = "Daño en 165 colegios oficiales [1] y 58.000 estudiantes afectados [1] [2].";
    expect(segmentosConCitas(texto, resueltas)).toEqual([
      { tipo: "texto", texto: "Daño en 165 colegios oficiales" },
      { tipo: "cita", numeros: [1] },
      { tipo: "texto", texto: " y 58.000 estudiantes afectados" },
      { tipo: "cita", numeros: [1, 2] },
      { tipo: "texto", texto: "." },
    ]);
  });

  it("detecta citas fuera de rango y limpia marcadores sin dejar espacios sueltos", () => {
    expect(citasEnTexto("Dato [2] y otro [1, 4].")).toEqual([2, 1, 4]);
    expect(citasFueraDeRango("Dato [2] y otro [1, 4].", 2)).toEqual([4]);
    expect(quitarCitas("Daño en 165 colegios [1] y 58.000 estudiantes [1, 2].")).toBe(
      "Daño en 165 colegios y 58.000 estudiantes.",
    );

    const limpio = perfilSinCitas({
      ...perfilBase,
      problema: "Sedes dañadas por sismo de 7,4 Mw [1].",
      causas: ["165 colegios con daños [1].", "Falta de recursos [2]."],
    });
    expect(limpio.problema).toBe("Sedes dañadas por sismo de 7,4 Mw.");
    expect(limpio.causas).toEqual(["165 colegios con daños.", "Falta de recursos."]);
  });

  it("deja sin pastillas los textos sin marcas y omite las marcas que no apuntan a una fuente", () => {
    const resueltas = resolverFuentesIdea({
      fuentes: [{ titulo: "UNGRD", url: "https://ungrd.gov.co/sismo", documento: null, aporta: "165 colegios con daños" }],
    });
    // Ideación anterior a las citas: la cifra coincide con la fuente, pero no se adivina.
    const sinMarcas = "Daño en 165 colegios con daños tras el sismo.";
    expect(segmentosConCitas(sinMarcas, resueltas)).toEqual([{ tipo: "texto", texto: sinMarcas }]);
    expect(segmentosConCitas("Daño en 165 colegios [3].", resueltas)).toEqual([{ tipo: "texto", texto: "Daño en 165 colegios." }]);
  });

  it("dice dónde se cita una fuente y renumera las citas sin tocar el resto del texto", () => {
    const perfil = {
      ...perfilBase,
      problema: "Daño en 165 colegios [1] y 58.000 estudiantes afectados [2, 3].",
      causas: ["Sismo de 7,4 Mw [3]", "Falta de recursos municipales"],
      costoEstimado: { rango: "$5.000 a $8.000 millones", base: "Tres proyectos similares [2]" },
    };
    expect(dondeSeCita(perfil, 3)).toEqual(["Problema central", "Causa 1"]);
    expect(dondeSeCita(perfil, 4)).toEqual([]);

    const corrido = renumerarCitas(perfil, (n) => (n > 1 ? n - 1 : n));
    expect(corrido.problema).toBe("Daño en 165 colegios [1] y 58.000 estudiantes afectados [1, 2].");
    expect(corrido.causas).toEqual(["Sismo de 7,4 Mw [2]", "Falta de recursos municipales"]);
    expect(corrido.costoEstimado?.base).toBe("Tres proyectos similares [1]");
    expect(corrido.resumen).toBe(perfil.resumen);
  });

  it("lee, renumera y quita las citas con página", () => {
    const texto = "En 29 sedes [1, p. 74, Tabla 71; 3].";
    expect(citasFueraDeRango(texto, 2)).toEqual([3]);
    expect(quitarCitas(texto)).toBe("En 29 sedes.");
    expect(renumerarCitas({ ...perfilBase, problema: texto }, (n) => (n > 2 ? n - 1 : n)).problema).toBe("En 29 sedes [1, p. 74, Tabla 71][2].");
    const fuentes = [{ titulo: "TECNICO.pdf", url: null, documento: "TECNICO.pdf", aporta: "x" }];
    expect(segmentosConCitas(texto, resolverFuentesIdea({ fuentes, documentos: DOCUMENTOS, biblioteca: BIBLIOTECA }))).toEqual([
      { tipo: "texto", texto: "En 29 sedes" },
      { tipo: "cita", numeros: [1], lugares: { 1: "p. 74, Tabla 71" } },
      { tipo: "texto", texto: "." },
    ]);
  });

  it("enlaza la fuente que da la cifra de población y no la que el texto descarta", () => {
    const fuentes = [
      { titulo: "TECNICO 4 ABRIL.pdf", url: null, documento: "TECNICO 4 ABRIL.pdf", aporta: "521 estudiantes" },
      { titulo: "MGA.pdf", url: null, documento: "MGA.pdf", aporta: "3.145 de las cuatro instituciones" },
    ];
    const resueltas = resolverFuentesIdea({ fuentes, documentos: DOCUMENTOS, biblioteca: BIBLIOTECA });
    const numeros = (texto: string) => resolverFuenteSuelta(fraseDeLaFuente(texto, fuentes), resueltas).map((f) => f.numero);
    expect(numeros("TECNICO 4 ABRIL.pdf, págs. 54-57 (Tablas 41 a 45). La cifra de 3.145 de la ficha MGA [2] no aplica.")).toEqual([1]);
    expect(numeros("Ficha MGA [2] y documento técnico [1]")).toEqual([2, 1]);
  });

  it("resuelve la fuente suelta de población por URL, título o documento", () => {
    const resueltas = resolverFuentesIdea({
      fuentes: [{ titulo: "Secretaría de Educación de Pereira", url: "https://pereira.gov.co/edu", documento: null, aporta: "58.000 estudiantes" }],
      documentos: DOCUMENTOS,
      biblioteca: BIBLIOTECA,
    });

    expect(resolverFuenteSuelta("Secretaría de Educación, https://pereira.gov.co/edu", resueltas)[0]?.numero).toBe(1);
    expect(resolverFuenteSuelta("Diagnostico infraestructura educativa Pereira.pdf", resueltas, DOCUMENTOS)[0]?.destino.tipo).toBe(
      "expediente",
    );
  });
});
