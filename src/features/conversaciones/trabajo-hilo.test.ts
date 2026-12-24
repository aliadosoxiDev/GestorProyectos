import { describe, expect, it } from "vitest";
import type { TrabajoMensaje } from "@/db/schema";
import { frasesDeTrabajo, pasosDeLlamadas, resumenTrabajoMensaje } from "./trabajo-hilo";

const paginas: TrabajoMensaje["paginas"] = [
  { url: "https://terridata.dnp.gov.co/mocoa/", titulo: "TerriData Mocoa" },
  { url: "https://www.mineducacion.gov.co/matricula.pdf", titulo: null },
];

describe("pasosDeLlamadas", () => {
  it("muestra la fuente y los filtros aunque la consulta no tenga texto libre", () => {
    expect(pasosDeLlamadas([
      { toolName: "consultar_inversion_publica", input: { fuente: "ejecucion", bpin: "20200214000051", anio: 2021 } },
      { toolName: "consultar_unspsc", input: { consulta: "muebles" } },
    ])).toEqual([
      { tipo: "web", consulta: "Ejecución DNP, BPIN 20200214000051, 2021" },
      { tipo: "web", consulta: "UNSPSC, muebles" },
    ]);
  });

  it("reconoce la búsqueda de Claude y la del worker local, las páginas y la biblioteca", () => {
    expect(
      pasosDeLlamadas([
        { toolName: "web_search", input: { query: "matrícula Mocoa 2025" } },
        { toolName: "buscar_web", input: { consulta: " calamidad Mocoa " } },
        { toolName: "leer_pagina", input: { url: "https://terridata.dnp.gov.co/mocoa/" } },
        { toolName: "buscarEnReferencia", input: { consulta: "uso del suelo" } },
        { toolName: "leerReferencia", input: { documento: "anexo-1/04" }, output: { titulo: "Anexo 1, educación pública" } },
        { toolName: "leerReferencia", input: { documento: "no-existe" }, output: { encontrado: false } },
      ]),
    ).toEqual([
      { tipo: "web", consulta: "matrícula Mocoa 2025" },
      { tipo: "web", consulta: "calamidad Mocoa" },
      { tipo: "pagina", url: "https://terridata.dnp.gov.co/mocoa/" },
      { tipo: "biblioteca", consulta: "uso del suelo" },
      { tipo: "referencia", documento: "Anexo 1, educación pública" },
      { tipo: "referencia", documento: "no-existe" },
    ]);
  });

  it("no repite un paso igual a otro ya contado", () => {
    expect(
      pasosDeLlamadas([
        { toolName: "code_execution", input: { code: "await web_search(...)" } },
        { toolName: "web_search", input: { query: "matrícula Mocoa" } },
        { toolName: "web_search", input: { query: "matrícula Mocoa" } },
      ]),
    ).toEqual([{ tipo: "web", consulta: "matrícula Mocoa" }]);
  });

  it("anota las cuentas de la calculadora por su etiqueta", () => {
    const pasos = pasosDeLlamadas([
      {
        toolName: "calcular",
        input: { expresiones: [{ etiqueta: "costo total", expresion: "1 + 1" }, { etiqueta: " costo por estudiante ", expresion: "{costo total} / 2" }] },
      },
      { toolName: "calcular", input: { expresiones: [] } },
    ]);
    expect(pasos).toEqual([{ tipo: "calculo", etiquetas: ["costo total", "costo por estudiante"] }]);
    expect(frasesDeTrabajo({ pasos, paginas: [] })).toEqual(["Calculó costo total y costo por estudiante"]);
    expect(resumenTrabajoMensaje({ pasos, paginas: [] })).toBe("2 cuentas");
  });

  it("anota las ediciones de la ficha y la validación con lo que devolvieron", () => {
    const pasos = pasosDeLlamadas([
      { toolName: "editarFicha", input: {}, output: { aplicados: ["Causa 3 (nueva)", "Objetivo específico 3 (nueva)"], rechazos: [{ operacion: 2 }] } },
      { toolName: "editarFicha", input: {} },
      { toolName: "validarFicha", input: {}, output: { pasa: false, dictamen: "..." } },
    ]);
    expect(pasos).toEqual([
      { tipo: "edicion", aplicados: ["Causa 3 (nueva)", "Objetivo específico 3 (nueva)"], rechazos: 1 },
      { tipo: "edicion", aplicados: [], rechazos: 0 },
      { tipo: "validacion", pasa: false },
    ]);
    expect(frasesDeTrabajo({ pasos, paginas: [] })).toEqual([
      "Cambió en la ficha Causa 3 (nueva) y Objetivo específico 3 (nueva). El código le devolvió 1 para corregir",
      "Editó la ficha",
      "El validador revisó la ficha y dejó observaciones graves",
    ]);
    expect(resumenTrabajoMensaje({ pasos, paginas: [] })).toBe("2 ediciones de la ficha y validación");
  });

  it("guarda el código que corrió y si falló", () => {
    const input = { proposito: "cruce de sedes", archivos: [], codigo: "print(1)" };
    const pasos = pasosDeLlamadas([
      { toolName: "ejecutarCodigo", input, output: { error: "El código falló." } },
      { toolName: "ejecutarCodigo", input, output: { salida: "1" } },
    ]);
    expect(pasos).toEqual([
      { tipo: "codigo", proposito: "cruce de sedes", codigo: "print(1)", ok: false },
      { tipo: "codigo", proposito: "cruce de sedes", codigo: "print(1)", ok: true },
    ]);
    expect(frasesDeTrabajo({ pasos, paginas: [] })).toEqual(["Código con error: cruce de sedes", "Código: cruce de sedes"]);
    expect(resumenTrabajoMensaje({ pasos, paginas: [] })).toBe("2 ejecuciones de código");
  });

  it("ignora herramientas desconocidas y llamadas sin datos", () => {
    expect(pasosDeLlamadas([{ toolName: "otra", input: {} }, { toolName: "web_search", input: { query: " " } }])).toEqual([]);
  });
});

describe("frasesDeTrabajo y resumenTrabajoMensaje", () => {
  const trabajo: TrabajoMensaje = {
    pasos: [
      { tipo: "web", consulta: "matrícula Mocoa" },
      { tipo: "web", consulta: "sedes rurales Mocoa" },
      { tipo: "pagina", url: "https://terridata.dnp.gov.co/mocoa" },
      { tipo: "referencia", documento: "Anexo 1, educación pública" },
    ],
    paginas,
  };

  it("cuenta lo que hizo en orden y nombra la página por su título", () => {
    expect(frasesDeTrabajo(trabajo)).toEqual([
      "Buscó en internet «matrícula Mocoa»",
      "Buscó en internet «sedes rurales Mocoa»",
      "Leyó TerriData Mocoa",
      "Leyó en la biblioteca Anexo 1, educación pública",
    ]);
  });

  it("resume en una línea", () => {
    expect(resumenTrabajoMensaje(trabajo)).toBe("2 búsquedas en internet, 1 página leída y 1 consulta a la biblioteca");
    expect(resumenTrabajoMensaje({ pasos: [], paginas: [] })).toBe("Contestó con lo que ya tenía");
  });
});

it("distingue la búsqueda en hilos de una consulta externa", () => {
  const pasos = pasosDeLlamadas([{ toolName: "buscarHilos", input: { consulta: "población" } }]);
  expect(frasesDeTrabajo({ pasos, paginas: [] })).toEqual(["Buscó en otros chats «población»"]);
  expect(resumenTrabajoMensaje({ pasos, paginas: [] })).toBe("1 búsqueda en otros chats");
});

it("cuenta el catálogo del acuerdo marco como consulta de precios, no de internet", () => {
  const pasos = pasosDeLlamadas([{ toolName: "consultar_acuerdo_marco", input: { consulta: "aula primaria", municipio: "Apía" } }]);
  expect(resumenTrabajoMensaje({ pasos, paginas: [] })).toBe("1 consulta de precios");
  expect(frasesDeTrabajo({ pasos, paginas: [] })[0]).toMatch(/^Consultó precios en «Acuerdo marco/);
});
