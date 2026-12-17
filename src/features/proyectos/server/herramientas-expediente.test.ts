import "server-only";
import { expect, it, vi } from "vitest";
import * as recuperacion from "@/lib/ai/recuperacion";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { herramientaBuscarEnExpediente, herramientasExpediente } from "./herramientas-expediente";

vi.mock("@/env", () => ({ env: {} }));
vi.mock("@/lib/storage", () => ({ descargarDocumento: vi.fn() }));
vi.mock("@/lib/ai/recuperacion", async (original) => {
  const modulo = await original<typeof import("@/lib/ai/recuperacion")>();
  return { ...modulo, buscadorDe: vi.fn(modulo.buscadorDe) };
});
const opciones = { toolCallId: "expediente", messages: [], context: {} };
const doc = { documento: "doc1", titulo: "Ficha.pdf", version: null, texto: "inicio ".repeat(10000) + "\n[Página 90]\nMatrícula rural de 420 niños" };

it("recupera el final de un documento grande y solo permite ampliar la versión del proyecto", async () => {
  const herramientas = herramientasExpediente({ textos: [doc], documentos: [] });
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
  const buscar = herramientaBuscarEnExpediente({ textos: [doc] }).execute!;
  await buscar({ consulta: "Matrícula" }, opciones);
  await buscar({ consulta: "niños rurales" }, opciones);
  expect(indexar).toHaveBeenCalledTimes(1);
  await buscar({ consulta: "Matrícula", documento: "Ficha.pdf" }, opciones);
  await buscar({ consulta: "niños", documento: "Ficha.pdf" }, opciones);
  expect(indexar).toHaveBeenCalledTimes(2);
});

it("avisa qué documentos no entraron en la búsqueda", async () => {
  const sinTexto = Array.from({ length: 12 }, (_, i) => `Encuesta ${i + 1}.docx`);
  const buscar = herramientaBuscarEnExpediente({ textos: [doc], sinTexto }).execute!;
  const salida = await buscar({ consulta: "Matrícula" }, opciones);
  expect(salida).toMatchObject({ documentosSinTexto: expect.stringContaining("12 documentos no entraron") });
  expect(salida).toMatchObject({ documentosSinTexto: expect.stringContaining("Encuesta 10.docx y 2 más") });
  const deUno = await buscar({ consulta: "Matrícula", documento: "Encuesta 3.docx" }, opciones);
  expect(deUno).toMatchObject({ resultados: [], documentosSinTexto: expect.stringContaining("1 documento no entró") });
  expect(await buscar({ consulta: "Matrícula", documento: "Ficha.pdf" }, opciones)).not.toHaveProperty("documentosSinTexto");
});

it("acepta el nombre del documento como lo acepta leerDocumentoExpediente", async () => {
  const otro = { ...doc, documento: "doc2", titulo: "Ficha técnica.pdf", texto: "Matrícula urbana de 300 niños" };
  const buscar = herramientaBuscarEnExpediente({ textos: [doc, otro], sinTexto: ["Encuesta Apía.docx"] }).execute!;
  expect(await buscar({ consulta: "Matrícula", documento: "ficha" }, opciones)).toMatchObject({ resultados: [expect.objectContaining({ documento: "doc1" })] });
  expect(await buscar({ consulta: "Matrícula", documento: "FICHA TECNICA" }, opciones)).toMatchObject({ resultados: [expect.objectContaining({ documento: "doc2" })] });
  expect(await buscar({ consulta: "Matrícula", documento: "doc2" }, opciones)).toMatchObject({ resultados: [expect.objectContaining({ documento: "doc2" })] });
  expect(await buscar({ consulta: "Matrícula", documento: "fich" }, opciones)).toMatchObject({ resultados: [], candidatos: ["Ficha.pdf", "Ficha técnica.pdf"] });
  expect(await buscar({ consulta: "Matrícula", documento: "encuesta apia" }, opciones)).toMatchObject({ resultados: [], documentosSinTexto: expect.stringContaining("Encuesta Apía.docx") });
  expect(await buscar({ consulta: "Matrícula", documento: "Presupuesto" }, opciones)).toMatchObject({ resultados: [], aviso: expect.stringContaining("no está en el expediente") });
});
