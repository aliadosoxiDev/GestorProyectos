import "server-only";
import { expect, it, vi } from "vitest";
import { huellaTexto } from "@/lib/ai/recuperacion";
import { herramientasExpediente } from "./herramientas-expediente";

vi.mock("@/env", () => ({ env: {} }));
const opciones = { toolCallId: "expediente", messages: [], context: {} };
const doc = { documento: "doc1", titulo: "Ficha.pdf", version: null, texto: "inicio ".repeat(10000) + "\n[Página 90]\nMatrícula rural de 420 niños" };

it("recupera el final de un documento grande y solo permite ampliar la versión del proyecto", async () => {
  const herramientas = herramientasExpediente([doc]);
  const busqueda = await herramientas.buscarEnExpediente.execute!({ consulta: "Matrícula" }, opciones);
  expect(busqueda).toMatchObject({ resultados: [expect.objectContaining({ pagina: 90 })] });
  const leer = herramientas.leerExpediente.execute!;
  const entrada = { documento: doc.documento, huella: huellaTexto(doc.texto), desde: doc.texto.indexOf("Matrícula") };
  expect(await leer(entrada, opciones)).toMatchObject({ texto: "Matrícula rural de 420 niños" });
  expect(await leer({ ...entrada, documento: "otro" }, opciones)).not.toHaveProperty("texto");
  expect(await leer({ ...entrada, huella: huellaTexto("anterior") }, opciones)).not.toHaveProperty("texto");
});
