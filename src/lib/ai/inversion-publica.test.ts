import { afterEach, expect, it, vi } from "vitest";
import { buscarInversion, consultaInversion } from "./inversion-publica";
import { buscarUnspsc, prefijoUnspsc } from "./unspsc";

vi.mock("@/env", () => ({ env: {} }));
afterEach(() => vi.unstubAllGlobals());

it("limita y ordena las páginas de SECOP, conserva las comillas como datos", () => {
  const { url } = consultaInversion({ fuente: "contratos", municipio: "O'Brien", anio: 2024, unspsc: "80111600", pagina: 2 });
  expect(url.pathname).toBe("/resource/jbjy-vk9h.json");
  expect(url.searchParams.get("$where")).toContain("upper(ciudad) in ('O''BRIEN')");
  expect(url.searchParams.get("$where")).toContain("'V1.801116%'");
  expect(url.searchParams.get("$where")).toContain("fecha_de_firma < '2025-01-01'");
  expect(url.searchParams.get("$offset")).toBe("5");
  expect(url.searchParams.get("$order")).toBe("fecha_de_firma DESC,:id");
  expect(url.searchParams.get("$select")).not.toContain("cuenta");
  // El orden de la entidad dice si el municipio es solo la sede de una entidad nacional.
  expect(url.searchParams.get("$select")).toContain(",orden,");
  expect(consultaInversion({ fuente: "procesos", consulta: "vía" }).url.searchParams.get("$select")).toContain("ordenentidad");
  expect(consultaInversion({ fuente: "secop1", consulta: "vía" }).url.searchParams.get("$select")).toContain("orden_entidad");
});

it("distingue la clase de SECOP I del producto de SECOP II", () => {
  const { url } = consultaInversion({ fuente: "secop1", municipio: "Mocoa", unspsc: "85111514" });
  expect(url.searchParams.get("$where")).toContain("SAN MIGUEL DE MOCOA");
  expect(url.searchParams.get("$where")).toContain("id_clase like '851115%'");
  expect(consultaInversion({ fuente: "procesos", unspsc: "85111514" }).url.searchParams.get("$where")).toContain("V1.85111514");
});

it("consulta todas las formas del municipio y del departamento según la fuente", () => {
  const where = (f: Parameters<typeof consultaInversion>[0]) => consultaInversion(f).url.searchParams.get("$where");
  expect(where({ fuente: "contratos", municipio: "Puerto Leguízamo" })).toContain("'LEGUÍZAMO'");
  expect(where({ fuente: "secop1", municipio: "Villagarzón" })).toContain("'VILLA GARZÓN/VILLA AMAZONICA'");
  expect(where({ fuente: "territorio", municipio: "Cali" })).toContain("'SANTIAGO DE CALI'");
  expect(where({ fuente: "territorio", departamento: "Quindío" })).toContain("'QUINDIO'");
  expect(where({ fuente: "contratos", departamento: "Bogotá" })).toContain("'DISTRITO CAPITAL DE BOGOTÁ'");
  expect(() => consultaInversion({ fuente: "contratos", municipio: "San Andrés" })).toThrow("Indica el departamento");
  expect(where({ fuente: "contratos", municipio: "San Andrés", departamento: "Antioquia" })).toContain("'SAN ANDRÉS DE CUERQUÍA'");
});

it("filtra UNSPSC según el nivel del código y el formato de cada fuente", () => {
  const where = (fuente: "secop1" | "contratos" | "paa", unspsc: string) => consultaInversion({ fuente, unspsc }).url.searchParams.get("$where");
  expect(where("contratos", "80110000")).toContain("like 'V1.8011%'");
  expect(where("contratos", "8011")).toContain("like 'V1.8011%'");
  expect(where("contratos", "V1.80111601")).toContain("like 'V1.80111601%'");
  expect(where("secop1", "72000000")).toContain("id_clase like '72%'");
  expect(where("secop1", "80111601")).toContain("id_clase like '801116%'");
  expect(where("paa", "80111600")).toContain("(categorias_unspsc like '801116%' OR categorias_unspsc like '%;801116%')");
  expect(() => consultaInversion({ fuente: "contratos", unspsc: "8011' OR 1=1" })).toThrow();
  expect(prefijoUnspsc("801")).toBeNull();
});

it("avisa las palabras de la necesidad que ningún antecedente contiene, sin contar el territorio", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([
    { id_contrato: "1", objeto_del_contrato: "Construcción de acueducto en Mocoa" },
  ])));
  const resultado = await buscarInversion({ fuente: "contratos", municipio: "Mocoa", similaresA: "acueducto veredal Mocoa" });
  expect(resultado.sinCobertura).toEqual(["veredal"]);
});

it("no omite filtros incompatibles ni permite consultas abiertas o páginas excesivas", () => {
  expect(() => consultaInversion({ fuente: "proyectos", municipio: "Mocoa" })).toThrow("municipio");
  expect(() => consultaInversion({ fuente: "ejecucion", anio: 2024 })).toThrow();
  expect(() => consultaInversion({ fuente: "tienda", consulta: "silla", pagina: 21 })).toThrow();
  expect(() => consultaInversion({ fuente: "proyectos", bpin: "1 OR 1" })).toThrow();
});

it("reintenta una indisponibilidad temporal y separa cinco filas sin exponer campos ajenos", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response("", { status: 503, headers: { "Retry-After": "0" } }))
    .mockResolvedValueOnce(Response.json(Array.from({ length: 6 }, (_, i) => ({ bpin: String(i), privado: "oculto" }))));
  vi.stubGlobal("fetch", fetch);
  const { documentos, siguiente } = await buscarInversion({ fuente: "territorio", municipio: "Mocoa" });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(documentos).toHaveLength(5);
  expect(siguiente).toBe(2);
  expect(documentos[0].paginas).toEqual(["bpin: 0"]);
});

it("distingue una fuente caída de una búsqueda sin resultados", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 400 })).mockResolvedValueOnce(Response.json([])));
  const fuente = "paa";
  await expect(buscarInversion({ fuente, consulta: "Mocoa" })).rejects.toThrow("400");
  expect(await buscarInversion({ fuente, consulta: "Mocoa" })).toEqual({ documentos: [], siguiente: null, sinCobertura: [] });
});

it("identifica la clase de un producto sin inventar su denominación individual", () => {
  expect(buscarUnspsc("V1.10101514")[0]?.codigo).toBe("10101500");
  expect(buscarUnspsc("animales de granja")[0]?.codigo).toBe("10101500");
  expect(buscarUnspsc("99999999")).toEqual([]);
  const familia = buscarUnspsc("8011");
  expect(familia.length).toBeGreaterThan(1);
  expect(familia.every((c) => c.codigo.startsWith("8011"))).toBe(true);
});

it("ordena contratos comparables solo entre candidatos de la selección y mantiene su evidencia", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([
    { id_contrato: "1", objeto_del_contrato: "Suministro de equipos de cómputo escolares" },
    { id_contrato: "2", objeto_del_contrato: "Pupitres para colegios" },
  ])));
  const resultado = await buscarInversion({ fuente: "contratos", municipio: "Mocoa", similaresA: "Mobiliario educativo" });
  expect(resultado.documentos).toHaveLength(1);
  expect(resultado.documentos[0].paginas[0]).toContain("id_contrato: 2");
  expect(new URL(resultado.documentos[0].url).searchParams.get("$limit")).toBe("41");
});
