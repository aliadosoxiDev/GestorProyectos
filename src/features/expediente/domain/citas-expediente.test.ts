import { describe, expect, it } from "vitest";
import { AVISO_SIN_CONSULTA, avisoCifrasDeMemoria, avisoSinConsulta, documentosCitados, documentosConsultados, fuentesCitadas, separarAvisoSinConsulta, sinCifrasAvisadas } from "./citas-expediente";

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
      expect(separarAvisoSinConsulta(`${inventada}\n\n${aviso}`)).toEqual({ respuesta: inventada, conAviso: true, conAvisoMemoria: false });
    }
    expect(separarAvisoSinConsulta(inventada)).toEqual({ respuesta: inventada, conAviso: false, conAvisoMemoria: false });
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

  describe("lo que Hugo leyó de segunda mano", () => {
    const [matriz, , , cdp] = documentos;
    const requisitos = llamada("leerRequisitos", {
      requisitos: [
        { codigo: "OXIR-14", justificacion: "Hay 306 sedes.", soportes: [matriz], comprobaciones: [] },
        { codigo: "OXIR-05", justificacion: "El valor es 9.120.000.000.", soportes: [cdp], comprobaciones: [] },
      ],
    });

    it("no avisa de la evidencia que trajo la evaluación en el turno", () => {
      expect(avisoSinConsulta(`OXIR-14: cubre 306 sedes [${matriz}].`, [requisitos], documentos)).toBeNull();
      expect(avisoSinConsulta(`El listado sigue pendiente en [${matriz}].`, [requisitos], documentos)).toBeNull();
    });

    it("avisa si la cifra no estaba junto a ese documento", () => {
      expect(avisoSinConsulta(`Cubre 412 sedes [${matriz}].`, [requisitos], documentos)).toContain(matriz);
      // La cifra existe, pero la evaluación la tomó de otro documento.
      expect(avisoSinConsulta(`Vale 9.120.000.000 [${matriz}].`, [requisitos], documentos)).toContain(matriz);
    });

    it("no avisa de una cifra del modelo con su fuente, y sí de otra", () => {
      const contexto = [`- Objetivo: 30.216 (con fuente: ${matriz})`, "- Afectada: 41.000 (sin respaldo)"];
      expect(avisoSinConsulta(`La población es de 30216 estudiantes [${matriz}].`, [], documentos, [], contexto)).toBeNull();
      expect(avisoSinConsulta(`La población es de 41.000 estudiantes [${matriz}].`, [], documentos, [], contexto)).toContain(matriz);
      // Sin cifra que cotejar, el contexto no respalda lo que se le haga decir.
      expect(avisoSinConsulta(`No hay cronograma [${matriz}].`, [], documentos, [], contexto)).toContain(matriz);
    });

    it("no avisa al contar que entró un documento después de la evaluación", () => {
      const contexto = ["=== EVALUACIÓN (del 24 de dic de 2026) ===", `El expediente cambió (documentos nuevos: ${cdp}). Puede afectar: OXIR-01, OXIR-12A.`];
      expect(avisoSinConsulta(`Desde el 24 de diciembre entró ${cdp}, que puede mover OXIR-01.`, [], documentos, [], contexto)).toBeNull();
      expect(avisoSinConsulta(`Entró ${cdp}, con 40 equipos.`, [], documentos, [], contexto)).toContain(cdp);
    });
  });

  it("citar un archivo no acusa a su copia ni al que contiene su nombre", () => {
    const copias = ["Oferta v8.xlsb", "Oferta v8 (2).xlsb", "Informe de validación.docx", "Informe de validación_Dic4.pdf"];
    expect(documentosCitados("Suma 13.197 [Oferta v8.xlsb].", copias)).toEqual([copias[0]]);
    expect(documentosCitados("Suma 13.197 [Oferta v8 (2).xlsb].", copias)).toEqual([copias[1]]);
    expect(documentosCitados("Validadas [Informe de validación_Dic4.pdf, pág. 2].", copias)).toEqual([copias[3]]);
    expect(documentosCitados("[Informe de validación.docx y Informe de validación_Dic4.pdf]", copias)).toEqual([copias[2], copias[3]]);
  });
});

describe("avisoCifrasDeMemoria", () => {
  const memoria = "AMP v8 $13.197.415.200,11, vence 31-dic-2026. 306 sedes.";
  const respuesta = "La conectividad suma $13.197.415.200 en 306 sedes, con corte a 2026.";

  it("avisa de la cifra que solo está en la memoria, con o sin centavos", () => {
    const aviso = avisoCifrasDeMemoria(respuesta, memoria, ["Población: 30.216"])!;
    expect(aviso).toContain("13.197.415.200");
    expect(aviso).not.toContain("306");
  });

  it("no avisa si la leyó en el turno, con cualquier separador", () => {
    for (const leido of ["Total: | $ 13,197,415,200.11", '{"total":13197415200.11}', "ya dijiste 13.197.415.200"]) {
      expect(avisoCifrasDeMemoria(respuesta, memoria, [leido])).toBeNull();
    }
  });

  it("leerla en el expediente la respalda, y pasarla por la calculadora no", () => {
    const output = { resultado: 13197415200, expresion: "13197415200 / 306" };
    expect(avisoCifrasDeMemoria(respuesta, memoria, [], [{ toolName: "buscarEnExpediente", output }])).toBeNull();
    expect(avisoCifrasDeMemoria(respuesta, memoria, [], [{ toolName: "calcular", output }])).toContain("13.197.415.200");
  });

  it("no avisa de cifras que no están en la memoria ni sin memoria", () => {
    expect(avisoCifrasDeMemoria("Son $7.473.699.200 de diferencia.", memoria, [])).toBeNull();
    expect(avisoCifrasDeMemoria(respuesta, "", [])).toBeNull();
  });

  it("vuelve a avisar si Hugo repite una cifra que ya había dado con aviso", () => {
    const anterior = `${respuesta} La población es 30.216.\n\n${avisoCifrasDeMemoria(respuesta, memoria, [])}\n\n(Hugo cambió la ficha.)`;
    expect(avisoCifrasDeMemoria(respuesta, memoria, [sinCifrasAvisadas(anterior)])).toContain("13.197.415.200");
    expect(sinCifrasAvisadas(anterior)).toContain("30.216");
  });

  it("no avisa si en un turno posterior la dio sin aviso, porque la verificó", () => {
    const anterior = `${respuesta}\n\n${avisoCifrasDeMemoria(respuesta, memoria, [])}`;
    expect(avisoCifrasDeMemoria(respuesta, memoria, [anterior, respuesta].map(sinCifrasAvisadas))).toBeNull();
  });

  it("los dos avisos se separan de la respuesta", () => {
    const aviso = avisoCifrasDeMemoria(respuesta, memoria, []);
    const citas = avisoSinConsulta(inventada, [], documentos);
    expect(separarAvisoSinConsulta(`${respuesta}\n\n${citas}\n\n${aviso}`)).toEqual({ respuesta, conAviso: true, conAvisoMemoria: true });
  });
});
