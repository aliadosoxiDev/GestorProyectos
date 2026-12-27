import { afterEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

const env = vi.hoisted(() => ({ NODE_ENV: "development", TAVILY_API_KEY: "prueba", SEARXNG_URL: "http://localhost:8890" }) as Record<string, string | undefined>);
vi.mock("@/env", () => ({ env }));

import { herramientasBusqueda, type RegistroBusquedaLocal } from "./busqueda-local";
import { encabezadoDeHoja, hojasDeLibro, tamanoDescomprimido } from "./libro-web";

const opciones = { toolCallId: "1", messages: [], context: {} };
const url = "https://8.8.8.8/anexo.xls";

function censo(tipo: XLSX.BookType = "xlsx"): Uint8Array<ArrayBuffer> {
  const hoja = XLSX.utils.aoa_to_sheet([
    ["Censo 2018"],
    ["Código", "Departamento", "Municipio", "Hogares", "Población total"],
    ["05", "Antioquia", "", 1983566, 5974788],
    ["86", "Putumayo", "", 107053, 283197],
    ["86001", "Putumayo", "Mocoa", 18556, 48422],
  ]);
  for (const c of ["D3", "E3", "D4", "E4", "D5", "E5"]) hoja[c].z = "#,##0";
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Contenido"]]), "Índice");
  XLSX.utils.book_append_sheet(libro, hoja, "CNPV");
  return new Uint8Array(XLSX.write(libro, { type: "array", bookType: tipo, compression: true }));
}

function iniciar(respuesta: () => Response) {
  const fetch = vi.fn(async (...args: unknown[]) => (void args, respuesta()));
  vi.stubGlobal("fetch", fetch);
  const registro: RegistroBusquedaLocal = { fuentes: new Map(), lecturas: new Map(), busquedas: 0, creditosTavily: 0 };
  return { fetch, registro, ...herramientasBusqueda({ maxBusquedas: 4, registro }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete env.BUSCADOR_WEB;
});

describe("hojasDeLibro", () => {
  it.each(["xlsx", "biff8"] as const)("lee %s con los miles en notación colombiana", (tipo) => {
    const { nombres, textos } = hojasDeLibro(censo(tipo));
    expect(nombres).toEqual(["Índice", "CNPV"]);
    expect(textos[1]).toContain("86 | Putumayo |  | 107.053 | 283.197");
  });
  it("separa el título y los nombres de las columnas de los datos", () => {
    expect(encabezadoDeHoja(hojasDeLibro(censo()).textos[1])).toBe("Censo 2018\nCódigo | Departamento | Municipio | Hogares | Población total");
    expect(encabezadoDeHoja("Mes | 2024 | 2025\nEnero | 5,2 | 5,1")).toBe("Mes | 2024 | 2025");
  });
  it("sabe cuánto ocupa el zip sin abrirlo", () => {
    const bytes = censo();
    expect(tamanoDescomprimido(bytes)).toBeGreaterThan(bytes.length);
    expect(tamanoDescomprimido(censo("biff8"))).toBe(0);
  });
});

describe("leer_pagina con un Excel", () => {
  const excel = () => new Response(censo(), { headers: { "Content-Type": "application/vnd.ms-excel" } });

  it("devuelve la fila con los nombres de sus columnas", async () => {
    const { lectura, registro } = iniciar(excel);
    const r = await lectura.leer_pagina.execute!({ url, frase: "putumayo |  |" }, opciones);
    expect(r).toMatchObject({ hojas: ["Índice", "CNPV"] });
    const { texto } = r as { texto: string };
    expect(texto).toContain("Hoja 2: CNPV\nCenso 2018\nCódigo | Departamento | Municipio | Hogares | Población total\n");
    expect(registro.lecturas.get(url)).toHaveLength(1);
  });
  it("busca la fila sin distinguir mayúsculas y deja fuera las demás", async () => {
    const { lectura } = iniciar(excel);
    const { texto } = (await lectura.leer_pagina.execute!({ url, frase: "PUTUMAYO" }, opciones)) as { texto: string };
    expect(texto).toContain("283.197");
    expect(texto).not.toContain("Antioquia");
  });
  it("pide una hoja y rechaza la que no existe", async () => {
    const { lectura } = iniciar(excel);
    expect(((await lectura.leer_pagina.execute!({ url, pagina: 1 }, opciones)) as { texto: string }).texto).toContain("Contenido");
    expect(await lectura.leer_pagina.execute!({ url, pagina: 9 }, opciones)).toHaveProperty("error");
  });
  it("por tema también trae el encabezado", async () => {
    const { lectura } = iniciar(excel);
    const r = (await lectura.leer_pagina.execute!({ url, tema: "población Putumayo" }, opciones)) as { fragmentos: { texto: string }[] };
    expect(r.fragmentos[0].texto).toContain("Hogares | Población total");
  });
  it("una página de error en la dirección del archivo se lee como HTML", async () => {
    const { lectura } = iniciar(() => new Response("<p>No encontrado</p>", { headers: { "Content-Type": "text/html" } }));
    expect(((await lectura.leer_pagina.execute!({ url }, opciones)) as { texto: string }).texto).toContain("No encontrado");
  });
});

describe("buscador en desarrollo", () => {
  const vacio = () => Response.json({ results: [{ url: "https://a.gov.co/1" }] });
  const destino = async () => {
    const { busqueda, fetch } = iniciar(vacio);
    await busqueda!.buscar_web.execute!({ consulta: "Mocoa" }, opciones);
    return String(fetch.mock.calls[0][0]);
  };
  it("usa SearXNG aunque haya llave de Tavily", async () => {
    expect(await destino()).toContain("localhost:8890");
  });
  it("usa Tavily si se pide", async () => {
    env.BUSCADOR_WEB = "tavily";
    expect(await destino()).toContain("api.tavily.com");
  });
});
