import { describe, expect, it } from "vitest";
import type { TrabajoMensaje } from "@/db/schema";
import {
  anexarHallazgos,
  depurarHallazgos,
  frasesDeTrabajo,
  MAX_HALLAZGOS,
  pasosDeLlamadas,
  resumenTrabajoMensaje,
  SECCION_HALLAZGOS_HILO,
} from "./trabajo-hilo";

const paginas: TrabajoMensaje["paginas"] = [
  { url: "https://terridata.dnp.gov.co/mocoa/", titulo: "TerriData Mocoa" },
  { url: "https://www.mineducacion.gov.co/matricula.pdf", titulo: null },
];

describe("pasosDeLlamadas", () => {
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

  it("ignora herramientas desconocidas y llamadas sin datos", () => {
    expect(pasosDeLlamadas([{ toolName: "otra", input: {} }, { toolName: "web_search", input: { query: " " } }])).toEqual([]);
  });
});

describe("depurarHallazgos", () => {
  it("deja solo los datos con una página consultada en el turno, sin repetir", () => {
    const depurados = depurarHallazgos(
      [
        { dato: "Mocoa tiene 45.000 habitantes según el DANE.", url: "https://terridata.dnp.gov.co/mocoa#poblacion" },
        { dato: "Mocoa tiene 45.000 habitantes según el DANE.", url: "https://terridata.dnp.gov.co/mocoa" },
        { dato: "La matrícula rural cayó 12 % en 2025.", url: "https://inventada.gov.co/x" },
        { dato: "null", url: "https://terridata.dnp.gov.co/mocoa/" },
        { dato: "Sin URL pero con un dato largo.", url: null },
      ],
      paginas,
    );
    expect(depurados).toEqual([
      { dato: "Mocoa tiene 45.000 habitantes según el DANE.", url: "https://terridata.dnp.gov.co/mocoa#poblacion" },
    ]);
  });

  it("no pasa del tope", () => {
    const muchos = Array.from({ length: 12 }, (_, n) => ({ dato: `Dato número ${n} con fuente oficial.`, url: paginas[0].url }));
    expect(depurarHallazgos(muchos, paginas)).toHaveLength(MAX_HALLAZGOS);
  });

  it("devuelve vacío si no es una lista", () => expect(depurarHallazgos(null, paginas)).toEqual([]));
});

describe("anexarHallazgos", () => {
  const hallazgo = { dato: "Mocoa tiene 45.000 habitantes.", url: "https://terridata.dnp.gov.co/mocoa/" };

  it("crea la sección al final del informe", () => {
    expect(anexarHallazgos("## Población\n- Algo. Fuente: https://a.gov.co", [hallazgo])).toBe(
      `## Población\n- Algo. Fuente: https://a.gov.co\n\n${SECCION_HALLAZGOS_HILO}\n- Mocoa tiene 45.000 habitantes. Fuente: https://terridata.dnp.gov.co/mocoa/`,
    );
  });

  it("arma el informe si no había investigación", () => {
    expect(anexarHallazgos(null, [hallazgo])).toBe(
      `${SECCION_HALLAZGOS_HILO}\n- Mocoa tiene 45.000 habitantes. Fuente: https://terridata.dnp.gov.co/mocoa/`,
    );
  });

  it("suma a la sección que ya existe, antes de la siguiente, sin repetir líneas", () => {
    const informe = `## Población\n- A. Fuente: https://a.gov.co\n\n${SECCION_HALLAZGOS_HILO}\n- B. Fuente: https://b.gov.co\n\n## Sin confirmar\n- C`;
    const nuevo = { dato: "D.", url: "https://d.gov.co" };
    expect(anexarHallazgos(informe, [{ dato: "B.", url: "https://b.gov.co" }, nuevo])).toBe(
      `## Población\n- A. Fuente: https://a.gov.co\n\n${SECCION_HALLAZGOS_HILO}\n- B. Fuente: https://b.gov.co\n- D. Fuente: https://d.gov.co\n\n## Sin confirmar\n- C`,
    );
  });

  it("deja el informe igual si no hay nada nuevo", () => {
    expect(anexarHallazgos("## X\n- Y", [])).toBe("## X\n- Y");
    expect(anexarHallazgos(null, [])).toBeNull();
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
