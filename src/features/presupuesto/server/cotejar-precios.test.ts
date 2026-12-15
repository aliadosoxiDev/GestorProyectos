import "server-only";
import { expect, it, vi } from "vitest";
import acuerdo from "../../../../contenido/acuerdos-marco/dotaciones-escolares-iii.json";
import risaralda from "../../../../contenido/precios-unitarios/risaralda.json";
import { herramientasBusqueda, type RegistroBusquedaLocal } from "@/lib/ai/busqueda-local";
import { cotejarPrecios } from "./cotejar-precios";

vi.mock("@/env", () => ({ env: {} }));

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

it("acepta el precio citado de una consulta al acuerdo marco", async () => {
  const registro: RegistroBusquedaLocal = { fuentes: new Map(), lecturas: new Map(), busquedas: 0, creditosTavily: 0 };
  const { lectura } = herramientasBusqueda({ maxBusquedas: 1, registro });
  const opciones = { toolCallId: "1", messages: [], context: {} };
  const resultado = await lectura.consultar_acuerdo_marco.execute!({ consulta: "aula primaria", municipio: "Mocoa" }, opciones);
  expect(registro.busquedas).toBe(0);
  const [fragmento] = registro.lecturas.get(acuerdo.catalogo)!;
  expect(resultado).toMatchObject({ municipio: "Mocoa", items: expect.arrayContaining([expect.stringContaining(fragmento.evidencia)]) });
  const mediana = Number(fragmento.texto.match(/\| Todas las ofertas del municipio \|\s*\| \d+ \| [\d.]+ \| ([\d.]+) \|/)![1].replaceAll(".", ""));
  const precio = { id: "1", valor: mediana, incluyeIva: false, url: acuerdo.catalogo, fecha: acuerdo.actualizacion, evidencia: fragmento.evidencia };
  expect(cotejarPrecios([precio], registro.lecturas, new Set())).toEqual([precio]);
});

it("acepta el precio citado de un análisis de precios unitarios de la gobernación", async () => {
  const registro: RegistroBusquedaLocal = { fuentes: new Map(), lecturas: new Map(), busquedas: 0, creditosTavily: 0 };
  const { lectura } = herramientasBusqueda({ maxBusquedas: 1, registro });
  const opciones = { toolCallId: "1", messages: [], context: {} };
  const resultado = await lectura.consultar_precios_unitarios.execute!({ consulta: "1-01-05", municipio: "Pereira" }, opciones);
  expect(registro.busquedas).toBe(0);
  const [fragmento] = registro.lecturas.get(risaralda.pagina)!;
  expect(resultado).toMatchObject({ departamento: "Risaralda", items: [expect.stringContaining(fragmento.evidencia)] });
  const precio = { id: "1", valor: 1503, incluyeIva: false, url: risaralda.pagina, fecha: "2025-07-10", evidencia: fragmento.evidencia };
  expect(cotejarPrecios([precio], registro.lecturas, new Set())).toEqual([precio]);
});
