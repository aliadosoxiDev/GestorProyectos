import { describe, expect, it } from "vitest";
import { AVISO_SIN_CONSULTA, avisoSinConsulta, documentosCitados, documentosConsultados, fuentesCitadas, separarAvisoSinConsulta } from "./citas-expediente";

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

describe("fuentesCitadas", () => {
  const nombres = (texto: string, docs: string[]) => fuentesCitadas(texto, docs.map((nombre) => ({ nombre }))).map((d) => d.nombre);

  it("reconoce el archivo citado con página u hoja, y varios en un corchete", () => {
    expect(nombres("Son 306 sedes [Matricula_y_Dotacion_4Perfiles-v3.xlsx, hoja Totales].", documentos)).toEqual([documentos[0]]);
    expect(nombres("Ver [CDP.pdf, pág. 1 y Certificado CDP 2026.pdf]", documentos)).toEqual(["CDP.pdf", "Certificado CDP 2026.pdf"]);
  });

  it("no confunde un nombre con otro que lo contiene", () => {
    expect(nombres("Sale de [Certificado CDP 2026.pdf]", documentos)).toEqual(["Certificado CDP 2026.pdf"]);
  });

  it("una parte del nombre vale si apunta a un solo archivo", () => {
    const serie = ["Encuesta diagnóstica - Apía.docx", "Encuesta diagnóstica - Balboa.docx", "Informe de conectividad.pdf"];
    expect(nombres("[Encuesta diagnóstica]", serie)).toEqual([]);
    expect(nombres("[conectividad]", serie)).toEqual([serie[2]]);
  });

  it("un archivo de Drive se reconoce sin su carpeta, salvo que haya dos iguales", () => {
    expect(nombres("[Sedes.xlsx]", ["Insumos/Sedes.xlsx"])).toEqual(["Insumos/Sedes.xlsx"]);
    expect(nombres("[Sedes.xlsx]", ["Insumos/Sedes.xlsx", "Final/Sedes.xlsx"])).toEqual([]);
    expect(nombres("[Final/Sedes.xlsx]", ["Insumos/Sedes.xlsx", "Final/Sedes.xlsx"])).toEqual(["Final/Sedes.xlsx"]);
  });

  it("una palabra suelta igual a un nombre corto no es una cita", () => {
    expect(nombres("El presupuesto está listo.", ["Presupuesto.xlsx"])).toEqual([]);
  });
});

describe("avisoSinConsulta", () => {
  const llamada = (toolName: string, output?: unknown) => ({ toolName, output });

  it("avisa solo si citó el expediente sin consultarlo", () => {
    expect(avisoSinConsulta(inventada, [], documentos)).toContain(documentos[0]);
    const calculo = llamada("calcularTablasExpediente", { documentos: [{ documento: documentos[0], tablas: [] }] });
    expect(avisoSinConsulta(inventada, [calculo], documentos)).toBeNull();
    // Consultar solo la biblioteca no cuenta como leer el expediente.
    expect(avisoSinConsulta(inventada, [llamada("buscarEnReferencia")], documentos)).toContain(documentos[0]);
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

  it("no avisa de un archivo que solo nombra, y sí del que dice algo", () => {
    const nombra = "La fuente [9] agrupa tres archivos. Puedo corregirla para que cite los nombres exactos (Certificado CDP 2026.pdf).\n- Certificado CDP 2026.pdf";
    expect(avisoSinConsulta(nombra, [], documentos)).toBeNull();
    expect(avisoSinConsulta(`${nombra}\nEl Certificado CDP 2026.pdf acredita los recursos.`, [], documentos)).toContain(documentos[3]);
    expect(avisoSinConsulta(`${nombra}\nCertificado CDP 2026.pdf: 40 equipos.`, [], documentos)).toContain(documentos[3]);
  });

  it("no avisa del catálogo que devolvió la consulta de precios", () => {
    const catalogo = "Muebles/007.-catalogo-_dotacion_escolar_iii_gen_v7_0.xlsx";
    const precios = llamada("consultar_acuerdo_marco", { url: "https://www.colombiacompra.gov.co/uploads/007.-catalogo-_dotacion_escolar_iii_gen_v7_0.xlsx" });
    const cita = "Vale $ 1.684.551 [007.-catalogo-_dotacion_escolar_iii_gen_v7_0.xlsx].";
    expect(avisoSinConsulta(cita, [precios], [catalogo])).toBeNull();
    expect(avisoSinConsulta(cita, [], [catalogo])).toContain(catalogo);
    expect(avisoSinConsulta(`${cita} ${inventada}`, [precios], [catalogo, ...documentos])).toContain(documentos[0]);
  });

  it("no avisa de los documentos que ya respaldan lo que Hugo tiene a la vista", () => {
    expect(avisoSinConsulta(inventada, [], documentos, [documentos[0]])).toBeNull();
  });
});
