import { describe, expect, it } from "vitest";
import { documentosClave, type CandidatoClave } from "./documentos-clave";

const doc = (nombre: string, caracteres: number, extra: Partial<CandidatoClave> = {}): CandidatoClave => ({
  nombre,
  mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  texto: { estado: "texto", caracteres, huella: nombre },
  ...extra,
});

describe("documentosClave", () => {
  it("elige los que describen el proyecto, el técnico primero, sin hojas de cálculo, copias ni variantes", () => {
    const tecnico = doc("Documento_Tecnico_MGA_Conectividad.docx", 65_000);
    const justificacion = doc("JUSTIFICACIÓN DE PROYECTO_.docx", 20_000);
    const ficha = doc("D0021.pdf", 30_000, { texto: { estado: "texto", caracteres: 30_000, huella: "f", ficha: { categoria: "Documentos técnicos" } } });
    const encuesta = doc("ENCUESTA DIAGNÓSTICA_F - QUINCHÍA.docx", 112_000);
    const libro = doc("Plantilla MGA.xlsx", 70_000, { mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const copia = doc("ANEXO_2_OK_ComponenteTecnico.docx", 30_000, { texto: { estado: "texto", caracteres: 30_000, huella: "anexo" } });
    const anexo = doc("ANEXO_2_ComponenteTecnico.docx", 30_000, { texto: { estado: "texto", caracteres: 30_000, huella: "anexo" } });
    const variante = doc("ANEXO_2_ComponenteTecnico (2).docx", 30_500, { texto: { estado: "texto", caracteres: 30_500, huella: "otra" } });
    const elegidos = documentosClave([encuesta, ficha, libro, tecnico, copia, anexo, variante, justificacion], 200_000);
    expect(elegidos.map((d) => d.nombre)).toEqual([
      "Documento_Tecnico_MGA_Conectividad.docx",
      "JUSTIFICACIÓN DE PROYECTO_.docx",
      "ANEXO_2_OK_ComponenteTecnico.docx",
      "D0021.pdf",
    ]);
  });

  it("no pasa del tope, pero sigue con los que caben", () => {
    const grande = doc("Documento técnico MGA.docx", 150_000);
    const chico = doc("Análisis de conveniencia.docx", 40_000);
    expect(documentosClave([grande, chico], 100_000).map((d) => d.nombre)).toEqual(["Análisis de conveniencia.docx"]);
    expect(documentosClave([chico, grande], 200_000).map((d) => d.nombre)).toEqual(["Documento técnico MGA.docx", "Análisis de conveniencia.docx"]);
  });

  it("deja fuera la biblioteca y lo que no tiene texto", () => {
    expect(documentosClave([
      doc("Manual MGA.pdf", 10_000, { referencia: "Manual MGA" }),
      doc("Perfil del proyecto.pdf", 0, { texto: { estado: "sin_texto", caracteres: 0 } }),
    ], 100_000)).toEqual([]);
  });
});
