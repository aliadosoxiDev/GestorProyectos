import { afterEach, expect, it, vi } from "vitest";
import { datosAbiertos } from "./datos-abiertos";
import { separarOcr, cuerpoLimitado, herramientasBusqueda, type RegistroBusquedaLocal } from "./busqueda-local";
import { seleccionar } from "./lectura-web";

vi.mock("@/env", () => ({ env: { TAVILY_API_KEY: "prueba", SEARXNG_URL: "http://localhost:8890" } }));
afterEach(() => vi.unstubAllGlobals());

const opciones = { toolCallId: "1", messages: [], context: {} };
const url = "https://8.8.8.8/plan";
function iniciar() {
  const registro: RegistroBusquedaLocal = { fuentes: new Map(), lecturas: new Map(), busquedas: 0 };
  return { registro, ...herramientasBusqueda({ maxBusquedas: 1, registro }) };
}

it("encuentra una cifra en la página 143 y conserva el texto original", () => {
  const paginas = Array(250).fill("Portada ".repeat(100));
  paginas[142] = "Matrícula  rural 2025 de 450 alumnos.";
  const doc = { url, paginas, pdf: true, titulo: null };
  expect(seleccionar(doc, { frase: "matricula RURAL" }).fragmentos).toEqual([
    { pagina: 143, texto: "Matrícula rural 2025 de 450 alumnos." },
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
