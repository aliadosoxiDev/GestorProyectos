import { describe, expect, it } from "vitest";
import { AVISO_SIN_CONSULTA, avisoSinConsulta, documentosCitados, documentosConsultados, separarAvisoSinConsulta } from "./citas-expediente";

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
  const llamada = (toolName: string, output?: unknown) => ({ toolName, output });

  it("avisa solo si citó el expediente sin consultarlo", () => {
    expect(avisoSinConsulta(inventada, [], documentos)).toBe(AVISO_SIN_CONSULTA);
    const calculo = llamada("calcularTablasExpediente", { documentos: [{ documento: documentos[0], tablas: [] }] });
    expect(avisoSinConsulta(inventada, [calculo], documentos)).toBeNull();
    // Consultar solo la biblioteca no cuenta como leer el expediente.
    expect(avisoSinConsulta(inventada, [llamada("buscarEnReferencia")], documentos)).toBe(AVISO_SIN_CONSULTA);
    expect(avisoSinConsulta("Sin citas.", [], documentos)).toBeNull();
  });

  it("nombra el documento citado que no abrió aunque haya consultado otro", () => {
    const busqueda = llamada("buscarEnExpediente", { resultados: [{ documento: "id-1", titulo: documentos[2], pagina: 1 }] });
    const aviso = avisoSinConsulta(`${inventada} El CDP está vigente [CDP].`, [busqueda], documentos);
    expect(aviso).toContain(documentos[0]);
    expect(aviso).not.toContain("CDP.pdf");
    // Los pendientes de una llamada de tablas no se leyeron.
    const pendiente = llamada("leerTablasExpediente", { documentos: [], pendientes: [documentos[0]] });
    expect(avisoSinConsulta(inventada, [pendiente], documentos)).toContain(documentos[0]);
  });

  it("lista los documentos que devolvieron las herramientas del expediente", () => {
    const busqueda = llamada("buscarEnExpediente", { resultados: [{ documento: "id-1", titulo: documentos[2] }] });
    const tablas = llamada("leerTablasExpediente", { documentos: [{ documento: documentos[0] }], pendientes: [documentos[1]] });
    expect(documentosConsultados([busqueda, tablas, llamada("buscarEnReferencia", { titulo: documentos[3] })], documentos)).toEqual([documentos[0], documentos[2]]);
  });

  it("separa cualquiera de los dos avisos de la respuesta", () => {
    const parcial = avisoSinConsulta(inventada, [llamada("buscarEnExpediente", { resultados: [] })], documentos)!;
    for (const aviso of [AVISO_SIN_CONSULTA, parcial]) {
      expect(separarAvisoSinConsulta(`${inventada}\n\n${aviso}`)).toEqual({ respuesta: inventada, conAviso: true });
    }
    expect(separarAvisoSinConsulta(inventada)).toEqual({ respuesta: inventada, conAviso: false });
  });

  it("no avisa de los documentos que ya respaldan lo que Hugo tiene a la vista", () => {
    expect(avisoSinConsulta(inventada, [], documentos, [documentos[0]])).toBeNull();
  });
});
