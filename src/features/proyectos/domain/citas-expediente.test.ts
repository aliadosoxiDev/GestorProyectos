import { describe, expect, it } from "vitest";
import { AVISO_SIN_CONSULTA, avisoSinConsulta, documentosCitados } from "./citas-expediente";

const documentos = ["Matricula_y_Dotacion_4Perfiles-v3.xlsx", "ENCUESTA DIAGNÓSTICA_F - QUINCHÍA.docx", "CDP.pdf", "Certificado CDP 2026.pdf"];
const inventada = "El proyecto cubre 306 sedes [Matricula_y_Dotacion_4Perfiles-v3.xlsx], pestaña Totales.";

describe("documentosCitados", () => {
  it("reconoce el documento citado entre corchetes con o sin extensión, tildes ni mayúsculas", () => {
    expect(documentosCitados(inventada, documentos)).toEqual([documentos[0]]);
    expect(documentosCitados("Son 85 sedes [Encuesta diagnostica_F - Quinchia, pág. 3]", documentos)).toEqual([documentos[1]]);
    expect(documentosCitados("Hay 12 encuestas, una por municipio.", documentos)).toEqual([]);
    expect(documentosCitados("Ver [Anexo 1, pág. 52]", documentos)).toEqual([]);
  });

  it("reconoce el nombre completo con la extensión fuera de corchetes", () => {
    expect(documentosCitados("El valor sale del Certificado CDP 2026.pdf, página 2.", documentos)).toEqual([documentos[3]]);
    expect(documentosCitados("Falta el certificado de disponibilidad.", documentos)).toEqual([]);
  });
});

describe("avisoSinConsulta", () => {
  it("avisa solo si citó el expediente sin consultarlo", () => {
    expect(avisoSinConsulta(inventada, [], documentos)).toBe(AVISO_SIN_CONSULTA);
    expect(avisoSinConsulta(inventada, ["calcularTablasExpediente"], documentos)).toBeNull();
    // Consultar solo la biblioteca no cuenta como leer el expediente.
    expect(avisoSinConsulta(inventada, ["buscarEnReferencia"], documentos)).toBe(AVISO_SIN_CONSULTA);
    expect(avisoSinConsulta("Sin citas.", [], documentos)).toBeNull();
  });
});
