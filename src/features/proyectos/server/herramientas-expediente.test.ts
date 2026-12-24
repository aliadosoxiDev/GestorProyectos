import "server-only";
import { describe, expect, it, vi } from "vitest";
import * as recuperacion from "@/lib/ai/recuperacion";
import { huellaTexto, type TextoConsultable } from "@/lib/ai/recuperacion";
import { VERSION_EXTRACCION } from "@/lib/documentos/extraer-texto";
import {
  dentroDelTope, herramientaBuscarEnExpediente, herramientasExpediente, herramientaTablasExpediente,
  MAX_CARACTERES_LEIDOS_TABLAS, MAX_CARACTERES_TABLAS,
} from "./herramientas-expediente";
import { expedienteBuscable, type ExpedienteBuscable } from "./leer-documento-expediente";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("@/features/expediente/data/textos-de-versiones", () => ({ textosDeVersiones: vi.fn(async () => []) }));
vi.mock("@/features/expediente/data/tramo-de-texto", () => ({ tramoDeTexto: vi.fn(async () => null) }));
vi.mock("@/features/expediente/server/indexar-texto", () => ({ indexarVersion: vi.fn(async () => 1) }));
vi.mock("@/lib/ai/recuperacion", async (original) => {
  const modulo = await original<typeof import("@/lib/ai/recuperacion")>();
  return { ...modulo, buscadorDe: vi.fn(modulo.buscadorDe) };
});
/** Un expediente con estos textos ya cargados en el turno, sin índice en Postgres. */
function enMemoria(textos: TextoConsultable[], sinTexto: string[] = []): ExpedienteBuscable {
  const documentos = textos.map((t) => ({
    id: t.documento, nombre: t.titulo, origen: "manual" as const, createdAt: new Date(), versionId: `v-${t.documento}`, numero: 1,
    versionCreadaEn: new Date(), storagePath: "", mimeType: "", tamanoBytes: 0, sha256: null, referencia: null,
    texto: { version: VERSION_EXTRACCION, estado: "texto" as const, paginas: 0, caracteres: t.texto.length, huella: huellaTexto(t.texto), indice: null },
  }));
  return { ...expedienteBuscable(documentos, new Map(textos.map((t) => [`v-${t.documento}`, t.texto]))), sinTexto };
}

const opciones = { toolCallId: "expediente", messages: [], context: {} };
const doc = { documento: "doc1", titulo: "Ficha.pdf", version: null, texto: "inicio ".repeat(10000) + "\n[Página 90]\nMatrícula rural de 420 niños" };

it("recupera el final de un documento grande y solo permite ampliar la versión del proyecto", async () => {
  const herramientas = herramientasExpediente({ ...enMemoria([doc]), documentos: [] });
  const busqueda = await herramientas.buscarEnExpediente.execute!({ consulta: "Matrícula" }, opciones);
  expect(busqueda).toMatchObject({ resultados: [expect.objectContaining({ pagina: 90 })] });
  expect(busqueda).not.toHaveProperty("documentosSinTexto");
  const leer = herramientas.leerExpediente.execute!;
  const entrada = { documento: doc.documento, huella: huellaTexto(doc.texto), desde: doc.texto.indexOf("Matrícula") };
  expect(await leer(entrada, opciones)).toMatchObject({ texto: "Matrícula rural de 420 niños" });
  expect(await leer({ ...entrada, documento: "otro" }, opciones)).not.toHaveProperty("texto");
  expect(await leer({ ...entrada, huella: huellaTexto("anterior") }, opciones)).not.toHaveProperty("texto");
});

it("arma un buscador por selección y lo reutiliza en las búsquedas del turno", async () => {
  const indexar = vi.mocked(recuperacion.buscadorDe);
  indexar.mockClear();
  const buscar = herramientaBuscarEnExpediente(enMemoria([doc])).execute!;
  await buscar({ consulta: "Matrícula" }, opciones);
  await buscar({ consulta: "niños rurales" }, opciones);
  expect(indexar).toHaveBeenCalledTimes(1);
  await buscar({ consulta: "Matrícula", documento: "Ficha.pdf" }, opciones);
  await buscar({ consulta: "niños", documento: "Ficha.pdf" }, opciones);
  expect(indexar).toHaveBeenCalledTimes(2);
});

it("avisa qué documentos no entraron en la búsqueda", async () => {
  const sinTexto = Array.from({ length: 12 }, (_, i) => `Encuesta ${i + 1}.docx`);
  const buscar = herramientaBuscarEnExpediente(enMemoria([doc], sinTexto)).execute!;
  const salida = await buscar({ consulta: "Matrícula" }, opciones);
  expect(salida).toMatchObject({ documentosSinTexto: expect.stringContaining("12 documentos no entraron") });
  expect(salida).toMatchObject({ documentosSinTexto: expect.stringContaining("Encuesta 10.docx y 2 más") });
  const deUno = await buscar({ consulta: "Matrícula", documento: "Encuesta 3.docx" }, opciones);
  expect(deUno).toMatchObject({ resultados: [], documentosSinTexto: expect.stringContaining("1 documento no entró") });
  expect(await buscar({ consulta: "Matrícula", documento: "Ficha.pdf" }, opciones)).not.toHaveProperty("documentosSinTexto");
});

it("acepta el nombre del documento como lo acepta leerDocumentoExpediente", async () => {
  const otro = { ...doc, documento: "doc2", titulo: "Ficha técnica.pdf", texto: "Matrícula urbana de 300 niños" };
  const buscar = herramientaBuscarEnExpediente(enMemoria([doc, otro], ["Encuesta Apía.docx"])).execute!;
  expect(await buscar({ consulta: "Matrícula", documento: "ficha" }, opciones)).toMatchObject({ resultados: [expect.objectContaining({ documento: "doc1" })] });
  expect(await buscar({ consulta: "Matrícula", documento: "FICHA TECNICA" }, opciones)).toMatchObject({ resultados: [expect.objectContaining({ documento: "doc2" })] });
  expect(await buscar({ consulta: "Matrícula", documento: "doc2" }, opciones)).toMatchObject({ resultados: [expect.objectContaining({ documento: "doc2" })] });
  expect(await buscar({ consulta: "Matrícula", documento: "fich" }, opciones)).toMatchObject({ resultados: [], candidatos: ["Ficha.pdf", "Ficha técnica.pdf"] });
  expect(await buscar({ consulta: "Matrícula", documento: "encuesta apia" }, opciones)).toMatchObject({ resultados: [], documentosSinTexto: expect.stringContaining("Encuesta Apía.docx") });
  expect(await buscar({ consulta: "Matrícula", documento: "Presupuesto" }, opciones)).toMatchObject({ resultados: [], aviso: expect.stringContaining("no está en el expediente") });
});

describe("leerTablasExpediente", () => {
  const tabla = (sede: string, marca: string) => `Indicar el nivel de velocidad por sede.\n\n| Sede | Media | Baja |\n| ${sede} | ${marca} |\n| | | |`;
  const encuesta = (municipio: string, texto: string) => ({ documento: municipio, titulo: `ENCUESTA DIAGNÓSTICA_F - ${municipio}.docx`, version: null, texto });
  const textos = [
    encuesta("APÍA", tabla("Jordania", "X | ")),
    encuesta("BALBOA", tabla("Totui", " | X")),
    encuesta("SANTUARIO", "Todas las instituciones están PENDIENTE."),
    doc,
  ];
  const leer = (entrada: { documentos: string; encabezado: string }, sinTexto: string[] = []) =>
    herramientaTablasExpediente(enMemoria(textos, sinTexto)).execute!(entrada, opciones);

  it("trae las tablas de toda la serie y dice qué documentos no tienen la tabla o no tienen texto", async () => {
    const salida = await leer({ documentos: "encuesta diagnostica", encabezado: "nivel de velocidad" }, ["ENCUESTA DIAGNÓSTICA_F - QUINCHÍA.docx"]);
    expect(salida).toMatchObject({
      documentos: [
        { documento: "ENCUESTA DIAGNÓSTICA_F - APÍA.docx", tablas: [{ tabla: "| Sede | Media | Baja |\n| Jordania | X |  |" }] },
        { documento: "ENCUESTA DIAGNÓSTICA_F - BALBOA.docx" },
      ],
      sinTablas: [{ documento: "ENCUESTA DIAGNÓSTICA_F - SANTUARIO.docx", tablas: 0 }],
      documentosSinTexto: expect.stringContaining("QUINCHÍA"),
    });
    expect(salida).not.toHaveProperty("pendientes");
  });

  it("deja para otra llamada lo que no cabe, sin perder documentos", async () => {
    const grande = (n: number) => encuesta(`M${n}`, `Nivel de velocidad\n\n${Array.from({ length: 900 }, (_, i) => `| Sede ${n}-${i} | X |`).join("\n")}`);
    const muchos = Array.from({ length: 12 }, (_, n) => grande(n));
    const salida = await herramientaTablasExpediente(enMemoria(muchos)).execute!({ documentos: "encuesta", encabezado: "nivel de velocidad" }, opciones) as { documentos: unknown[]; pendientes: string[] };
    expect(salida.documentos.length).toBeGreaterThan(0);
    expect(salida.documentos.length + salida.pendientes.length).toBe(12);
    expect(JSON.stringify(salida.documentos).length).toBeLessThan(MAX_CARACTERES_TABLAS * 1.2);
  });

  it("muestra los encabezados de un documento cuyas tablas no coinciden", async () => {
    const hoja = encuesta("PERFILES", "## Hoja: Sheet1\nMUNICIPIO | SEDE | VEL_4P | TEC_4P\nAPÍA | La Floresta | 100 | Radio");
    const salida = await herramientaTablasExpediente(enMemoria([hoja])).execute!({ documentos: "perfiles", encabezado: "perfil" }, opciones);
    expect(salida).toMatchObject({ documentos: [], sinTablas: [{ tablas: 1, encabezados: ["MUNICIPIO | SEDE | VEL_4P | TEC_4P"] }] });
  });

  it("avisa si ningún documento tiene ese nombre", async () => {
    expect(await leer({ documentos: "presupuesto", encabezado: "valor total" })).toMatchObject({ documentos: [], aviso: expect.stringContaining("Ningún documento") });
  });
});

describe("calcularTablasExpediente", () => {
  const encuesta = (sedes: string) => `Indicar por sede el nivel de velocidad\n| Sede | Alta | Nula |\n${sedes}`;
  const serie = [
    { documento: "q", titulo: "ENCUESTA_F - QUINCHÍA.docx", version: null, texto: encuesta("| Opirama | | X |\n| Batero | X | |") },
    { documento: "g", titulo: "ENCUESTA_F - GUÁTICA.docx", version: null, texto: encuesta("| Tauma | | X |\n| Yarumal | | X |") },
    { documento: "o", titulo: "ENCUESTA_F - OTRA.docx", version: null, texto: "Sin tablas" },
  ];
  const calcular = herramientasExpediente({ ...enMemoria(serie), documentos: [] }).calcularTablasExpediente.execute!;

  it("calcula por documento y el total de la serie", async () => {
    const r = await calcular({ documentos: "ENCUESTA_F", encabezado: "nivel de velocidad", donde: [{ columna: "Nula", contiene: "X" }] }, opciones);
    expect(r).toMatchObject({
      documentos: [
        { documento: "ENCUESTA_F - QUINCHÍA.docx", tablas: [{ filas: 1, valores: ["Opirama"] }] },
        { documento: "ENCUESTA_F - GUÁTICA.docx", tablas: [{ filas: 2, valores: ["Tauma", "Yarumal"] }] },
      ],
      total: { tablas: 2, filas: 3 },
      sinTablas: ["ENCUESTA_F - OTRA.docx"],
    });
  });

  it("dice que el filtro de filas está en el nombre del documento en vez de dar 0", async () => {
    const r = await calcular({ documentos: "ENCUESTA_F", encabezado: "nivel de velocidad", filas: "QUINCHIA" }, opciones);
    expect(r).toMatchObject({ documentos: [], sinFilas: ["ENCUESTA_F - QUINCHÍA.docx", "ENCUESTA_F - GUÁTICA.docx"] });
    expect(r).not.toHaveProperty("total");
    expect((r as { avisoFilas: string }).avisoFilas).toContain('pide documentos "ENCUESTA_F - QUINCHÍA.docx" sin filas');
  });

  it("no suma dos veces un cuadro repetido y avisa de tablas con otras columnas o sin la columna", async () => {
    const cuadro = "Equipos por sede\n| Sede | Equipos |\n| Opirama | 4 |";
    const textos = [{ documento: "m", titulo: "MATRIZ.xlsx", version: null, texto: `${cuadro}\n\n${cuadro}\n\nResumen equipos por sede\n| Sede | Equipos | Meta |\n| Opirama | 4 | 5 |` }];
    const r = await herramientasExpediente({ ...enMemoria(textos), documentos: [] }).calcularTablasExpediente.execute!({ documentos: "MATRIZ", encabezado: "equipos sede", sumar: ["Equipos"] }, opciones);
    expect(r).toMatchObject({ total: { tablas: 2, sumas: { Equipos: 8 } }, avisosTotal: [expect.stringContaining("mismas columnas")] });
    const conError = await herramientasExpediente({ ...enMemoria(textos), documentos: [] }).calcularTablasExpediente.execute!({ documentos: "MATRIZ", encabezado: "equipos sede", sumar: ["Meta"] }, opciones);
    expect(conError).toMatchObject({ avisosTotal: [expect.stringContaining("1 tabla no entró")] });
  });

  it("no lee ni suma la copia de un documento con el mismo texto", async () => {
    const libro = "Equipos por sede\n| Sede | Equipos |\n| Opirama | 4 |\n| Batero | 3 |";
    const textos = [
      { documento: "a", titulo: "232.amp-conectividad.xlsb", version: null, texto: libro },
      { documento: "b", titulo: "232.amp-conectividad (2).xlsb", version: null, texto: libro },
    ];
    const herramientas = herramientasExpediente({ ...enMemoria(textos), documentos: [] });
    const r = await herramientas.calcularTablasExpediente.execute!({ documentos: "232.amp", encabezado: "equipos sede", sumar: ["Equipos"] }, opciones);
    expect(r).toMatchObject({
      documentos: [{ documento: "232.amp-conectividad.xlsb", tablas: [{ filas: 2 }] }],
      copias: [{ documento: "232.amp-conectividad (2).xlsb", igualA: "232.amp-conectividad.xlsb" }],
    });
    expect(r).not.toHaveProperty("total");
    const tablas = await herramientas.leerTablasExpediente.execute!({ documentos: "232.amp", encabezado: "equipos sede" }, opciones);
    expect(tablas).toMatchObject({ documentos: [{ documento: "232.amp-conectividad.xlsb" }], copias: [expect.anything()] });
  });

  it("avisa cuando el nombre no coincide con ningún documento", async () => {
    expect(await calcular({ documentos: "inexistente", encabezado: "velocidad" }, opciones)).toMatchObject({ documentos: [], aviso: expect.any(String) });
  });
});

it("leerTablasExpediente dice que el filtro de filas está en el nombre del documento", async () => {
  const textos = [{ documento: "q", titulo: "ENCUESTA_F - QUINCHÍA.docx", version: null, texto: "Velocidad por sede\n| Sede | Nula |\n| Opirama | X |" }];
  const r = await herramientaTablasExpediente(enMemoria(textos)).execute!({ documentos: "ENCUESTA_F", encabezado: "velocidad sede", filas: "QUINCHIA" }, opciones);
  expect(r).toMatchObject({ documentos: [], sinFilas: ["ENCUESTA_F - QUINCHÍA.docx"], avisoFilas: expect.stringContaining('pide documentos "ENCUESTA_F - QUINCHÍA.docx" sin filas') });
  expect(r).not.toHaveProperty("sinTablas");
});

it("una llamada de tablas no lee más que el tope de caracteres, salvo el primer documento", () => {
  const doc = (nombre: string, caracteres: number) => ({ nombre, version: { caracteres } });
  const libro = doc("Catálogo.xlsx", 11_000_000);
  expect(dentroDelTope([libro, doc("Encuesta.docx", 100)])).toEqual({ dentro: [libro], fuera: [doc("Encuesta.docx", 100)] });
  const encuestas = Array.from({ length: 12 }, (_, i) => doc(`Encuesta ${i}.docx`, 50_000));
  expect(dentroDelTope(encuestas).fuera).toEqual([]);
  const grandes = Array.from({ length: 3 }, (_, i) => doc(`Libro ${i}.xlsx`, MAX_CARACTERES_LEIDOS_TABLAS / 2));
  expect(dentroDelTope(grandes)).toEqual({ dentro: grandes.slice(0, 2), fuera: grandes.slice(2) });
});

describe("cruzarTablasExpediente", () => {
  const cuadros = [
    { documento: "a", titulo: "Donación.xlsx", version: null, texto: "Cuadro de la donación\n\nMunicipio | Sede | Piezas\nApía | Principal | 360\nQuinchía | Risaraldita | 26" },
    { documento: "b", titulo: "Seguimiento.xlsx", version: null, texto: "Estado de las sedes\n\nMUNICIPIO | SEDE | Estado\nAPIA | SE PRINCIPAL | Verde\nQUINCHIA | SE MINA RICA | Verde" },
  ];
  const { cruzarTablasExpediente } = herramientasExpediente({ ...enMemoria(cuadros), documentos: [] });
  const a = { documento: "Donación", encabezado: "piezas", columnas: ["Municipio", "Sede"], filas: "" };
  const b = { documento: "Seguimiento", encabezado: "estado", columnas: ["MUNICIPIO", "SEDE"] };

  it("cruza los dos cuadros y nombra la fila que no aparece", async () => {
    expect(await cruzarTablasExpediente.execute!({ a, b, mostrarDeB: ["Estado"], sumarDeA: ["Piezas"] }, opciones)).toMatchObject({
      cruzan: { filas: 1, sumas: { Piezas: 360 } },
      sinCoincidencia: { filas: 1, sumas: { Piezas: 26 }, lista: [{ a: "Quinchía, Risaraldita" }] },
    });
  });

  it("no mezcla otra hoja del libro cuyas columnas solo se parecen", async () => {
    const libro = {
      ...cuadros[1],
      texto: `## Hoja: Hoja1\n\nMUNICIPIO | SEDE | Estado\nAPIA | SE PRINCIPAL | Verde\n\n## Hoja: Documentos\n\nID | Municipio | Sedes vinculadas | Estado\nD1 | APIA | S001 | Verde\nD2 | QUINCHIA | S234 | Verde`,
    };
    const { cruzarTablasExpediente: cruzar } = herramientasExpediente({ ...enMemoria([cuadros[0], libro]), documentos: [] });
    expect(await cruzar.execute!({ a: { ...b, filas: "Verde" }, b: a }, opciones)).toMatchObject({
      filasA: 1, cruzan: { filas: 1 }, tablasExcluidas: [expect.stringContaining("Documentos")],
    });
    // Sin una hoja con el nombre exacto, la parecida sigue sirviendo.
    expect(await cruzar.execute!({ a: { ...b, columnas: ["MUNICIPIO", "vinculadas"] }, b: a }, opciones)).toMatchObject({ filasA: 2 });
  });

  it("si falta una columna trae los encabezados para volver a pedirlo", async () => {
    expect(await cruzarTablasExpediente.execute!({ a, b, mostrarDeB: ["Color"] }, opciones)).toMatchObject({
      cuadro: "b", encabezados: ["MUNICIPIO | SEDE | Estado"], siguiente: expect.stringContaining("vuelve a llamar"),
    });
  });
});

it("separa lo que escribió Hugo para que no le quite el puesto al original", async () => {
  const original = { documento: "orig", titulo: "Diagnóstico.pdf", version: null, texto: "Conectividad requerida de 20 Mbps en 127 sedes" };
  const cotizacion = { documento: "hugo", titulo: "Solicitud de cotización.docx", version: null, texto: "Conectividad requerida: internet dedicado de 20 Mbps" };
  const expediente = enMemoria([cotizacion, original]);
  expediente.buscables = expediente.buscables.map((v) => (v.documento === "hugo" ? { ...v, deHugo: true } : v));
  const buscar = herramientaBuscarEnExpediente(expediente).execute!;
  expect(await buscar({ consulta: "conectividad requerida" }, opciones)).toMatchObject({
    resultados: [expect.objectContaining({ documento: "orig" })],
    escritosPorHugo: [expect.objectContaining({ documento: "hugo" })],
  });
  // Pedido por su nombre sí se busca en él, con el aviso.
  expect(await buscar({ consulta: "conectividad", documento: "Solicitud de cotización.docx" }, opciones)).toMatchObject({
    resultados: [expect.objectContaining({ documento: "hugo" })], aviso: expect.stringContaining("original"),
  });
});
