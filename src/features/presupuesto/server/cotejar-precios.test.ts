import "server-only";
import { expect, it } from "vitest";
import { cotejarPrecios } from "./cotejar-precios";

const url = "https://ejemplo.gov.co/lista.pdf";
const precio = { url, evidencia: "E-1", valor: 70319, id: "1", incluyeIva: false, fecha: null };
const lecturas = new Map([[url, [{ evidencia: "E-1", pagina: 42, texto: "Aula | 480,00 | $70.319,00" }]]]);

it("enlaza la página leída y rechaza cifras parciales y referencias ajenas", () => {
  const precios = [precio, { ...precio, valor: 319 }, { ...precio, evidencia: "E-2" }, { ...precio, url: url + "x" }];
  expect(cotejarPrecios(precios, lecturas, new Set())).toEqual([{ ...precio, url: url + "#page=42" }]);
});

it("admite fuentes nativas sin atribuirles una lectura inventada", () => {
  const nativa = { ...precio, evidencia: null };
  expect(cotejarPrecios([nativa, precio], new Map(), new Set([url]))).toEqual([nativa]);
});

it("descarta el importe de un contrato aunque coincida con la cifra y la evidencia", () => {
  const referencia = new Map([[url, [{ evidencia: "E-1", pagina: null, texto: "total: 70319", soloReferencia: true }]]]);
  expect(cotejarPrecios([precio], referencia, new Set())).toEqual([]);
});
