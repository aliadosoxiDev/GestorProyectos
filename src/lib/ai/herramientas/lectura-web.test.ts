import { afterEach, expect, it, vi } from "vitest";
import { datosAbiertos } from "./datos-abiertos";
import { separarOcr, cuerpoLimitado, herramientasBusqueda, type RegistroBusquedaLocal } from "./busqueda-local";
import { cifrasSinRespaldo, seleccionar } from "./lectura-web";

vi.mock("@/env", () => ({ env: { NODE_ENV: "production", TAVILY_API_KEY: "prueba", SEARXNG_URL: "http://localhost:8890" } }));
afterEach(() => vi.unstubAllGlobals());

const opciones = { toolCallId: "1", messages: [], context: {} };
const url = "https://8.8.8.8/plan";
function iniciar() {
  const registro: RegistroBusquedaLocal = { fuentes: new Map(), lecturas: new Map(), busquedas: 0, creditosTavily: 0 };
  return { registro, ...herramientasBusqueda({ maxBusquedas: 1, registro }) };
}

it("encuentra una cifra en la página 143 y conserva el texto original", () => {
  const paginas = Array(250).fill("Portada ".repeat(100));
  paginas[142] = "Matrícula  rural 2025 de 450 alumnos.";
  const doc = { url, paginas, pdf: true, titulo: null };
  expect(seleccionar(doc, { frase: "matricula RURAL" }).fragmentos).toEqual([
    { evidencia: expect.stringMatching(/^E-/), pagina: 143, texto: "Matrícula rural 2025 de 450 alumnos." },
  ]);
  expect(seleccionar(doc, { pagina: 143 }).resultado.texto).toContain("[Página 143]");
  expect(() => seleccionar(doc, { pagina: 251 })).toThrow();
});

it("comparte la descarga y limita las lecturas incluso con caché", async () => {
  const fetch = vi.fn(async () => new Response("<p>Inicio</p><table><tr><td>Escuelas</td><td>45</td></tr></table>", {
    headers: { "Content-Type": "text/html" },
  }));
  vi.stubGlobal("fetch", fetch);
  const { lectura, registro } = iniciar();
  const leer = lectura.leer_pagina.execute!;
  await leer({ url, frase: "ausente" }, opciones);
  expect(registro.lecturas.size).toBe(0);
  await leer({ url, tablas: true }, opciones);
  expect(registro.lecturas.get(url)?.[0].texto).toBe("| Escuelas | 45 |");
  expect(await leer({ url }, opciones)).toHaveProperty("error");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("usa SearXNG si falla Tavily, filtra dominios y distingue hallazgos de lecturas", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(
    Response.json({ results: [{ url: "https://dane.gov.co/a" }, { url: "https://dane.gov.co.example/a" }] }),
  );
  vi.stubGlobal("fetch", fetch);
  const { registro, busqueda } = iniciar();
  await busqueda!.buscar_web.execute!({ consulta: "Mocoa", soloOficiales: true }, opciones);
  expect([...registro.fuentes.keys()]).toEqual(["https://dane.gov.co/a"]);
  expect(registro.lecturas.size).toBe(0);
  expect(registro.busquedas).toBe(1);
});

it("convierte site: y filetype:pdf de la consulta en filtros de Tavily", async () => {
  const fetch = vi.fn(async () => Response.json({ results: [{ url: "https://otro.com/a.pdf" }, { url: "https://www.boyaca.gov.co/apu.pdf" }] }));
  vi.stubGlobal("fetch", fetch);
  const { registro, busqueda } = iniciar();
  await busqueda!.buscar_web.execute!({ consulta: "APU pupitre filetype:pdf site:gov.co" }, opciones);
  const init = (fetch.mock.calls[0] as unknown[])[1] as RequestInit;
  expect(JSON.parse(String(init.body))).toMatchObject({ query: "APU pupitre", include_domains: ["gov.co"], max_results: 20 });
  expect([...registro.fuentes.keys()]).toEqual(["https://www.boyaca.gov.co/apu.pdf"]);
});

it("limita la consulta de SECOP a texto libre", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json([{ ciudad: "Mocoa" }])));
  const doc = await datosAbiertos("Mocoa&$limit=500", "jbjy-vk9h");
  expect(new URL(doc.url).searchParams.get("$limit")).toBe("5");
  expect(doc.paginas[0]).toContain("Mocoa");
  await expect(datosAbiertos("Mocoa", "../ruta")).rejects.toThrow();
});

it("interrumpe el cuerpo sin tamaño declarado al superar el límite", async () => {
  await expect(cuerpoLimitado(new Response("12345"), 4)).rejects.toThrow("demasiado grande");
  expect(await cuerpoLimitado(new Response("1234"), 4)).toHaveLength(4);
});

it("rechaza transcripciones con números de página incorrectos", () => {
  expect(separarOcr("[Página 1]\nUno\n[Página 2]\nDos", 2)).toEqual(["Uno", "Dos"]);
  expect(() => separarOcr("[Página 2]\nUno", 1)).toThrow();
});

it("continúa después de las primeras doce páginas con coincidencias", () => {
  const doc = { url, paginas: Array(20).fill("Educación"), pdf: true, titulo: null };
  const { resultado } = seleccionar(doc, { frase: "educacion" });
  expect(resultado.continuarDesdePagina).toBe(13);
  expect(seleccionar(doc, { frase: "educacion", desdePagina: 13 }).fragmentos).toHaveLength(8);
});

it("recupera cantidades por columna en cada fila de PDF y conserva los identificadores", () => {
  const doc = { url, paginas: ["Escuelas | 4 | $70.319,00\nPuentes | 5 | 123,45", "Escuelas | 4 | $70.319,00"], pdf: true, titulo: null };
  const { resultado, fragmentos } = seleccionar(doc, { tablas: true, frase: "escuelas" });
  expect(resultado.filasNumericas?.[0].cantidades).toEqual([
    { columna: 2, original: "4", valor: 4 }, { columna: 3, original: "$70.319,00", valor: 70319 },
  ]);
  expect(resultado.texto).not.toContain("Puentes");
  expect(fragmentos[0].evidencia).not.toBe(fragmentos[1].evidencia);
  expect(seleccionar(doc, { pagina: 2 }).fragmentos[0].evidencia).toBe(fragmentos[1].evidencia);
});

it("respeta el presupuesto al buscar en paralelo y descarta dominios imitadores", async () => {
  const fetch = vi.fn(async () => Response.json({
    usage: { credits: 2 }, results: [{ url: "https://www.dane.gov.co/a" }, { url: "https://falsodane.gov.co/b" }],
  }));
  vi.stubGlobal("fetch", fetch);
  const { registro } = iniciar();
  const { busqueda } = herramientasBusqueda({ maxBusquedas: 2, registro });
  const buscar = busqueda!.buscar_web.execute!;
  const [, segunda] = await Promise.all([
    buscar({ consulta: "educación", avanzada: true, dominios: ["dane.gov.co"] }, opciones),
    buscar({ consulta: "Mocoa" }, opciones),
  ]);
  expect(segunda).toHaveProperty("error");
  expect(fetch).toHaveBeenCalledTimes(1);
  const init = (fetch.mock.calls[0] as unknown[])[1] as RequestInit;
  expect(JSON.parse(String(init.body))).toMatchObject({ search_depth: "advanced", include_domains: ["dane.gov.co"], include_usage: true });
  expect(registro.creditosTavily).toBe(2);
  expect([...registro.fuentes.keys()]).toEqual(["https://www.dane.gov.co/a"]);
});

it("asigna una evidencia por fila y comparte el límite con la búsqueda web", async () => {
  const fetch = vi.fn(async () => Response.json([{ total: 1500 }, { total: 2000 }]));
  vi.stubGlobal("fetch", fetch);
  const { lectura, registro, busqueda } = iniciar();
  await lectura.consultar_unspsc.execute!({ consulta: "papelería" }, opciones);
  expect(registro.busquedas).toBe(0);
  const resultado = await lectura.consultar_inversion_publica.execute!({ fuente: "tienda", consulta: "Mocoa" }, opciones);
  const filas = [...registro.lecturas.values()][0];
  expect(filas).toHaveLength(2);
  expect(filas[0].evidencia).not.toBe(filas[1].evidencia);
  expect(filas.every((fila) => fila.soloReferencia)).toBe(true);
  expect(resultado).toMatchObject({ filas: [expect.stringContaining(filas[0].evidencia), expect.stringContaining(filas[1].evidencia)] });
  expect(await busqueda!.buscar_web.execute!({ consulta: "Mocoa" }, opciones)).toHaveProperty("error");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("compara cifras sin importar los separadores de miles ni los decimales", () => {
  expect(cifrasSinRespaldo("45.123 habitantes", "45 123 habitantes")).toEqual([]);
  expect(cifrasSinRespaldo("1,5 km de vía", "1.5 kilómetros")).toEqual([]);
  expect(cifrasSinRespaldo("32 % en 2024", "del 23 %", "2024")).toEqual(["32"]);
  // Dos números seguidos en una tabla no se funden en uno.
  expect(cifrasSinRespaldo("12 sedes", "Sedes 12 15 20")).toEqual([]);
});
