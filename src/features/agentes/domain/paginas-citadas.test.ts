import { describe, expect, it } from "vitest";
import { avisoPaginasSinAbrir, separarAvisoWeb, urlsDe } from "./paginas-citadas";

const DECRETO = "https://www.funcionpublica.gov.co/eva/gestornormativo/norma.php?i=85235";
const buscada = { toolName: "buscar_web", input: { consulta: "x" }, output: { resultados: [{ url: DECRETO }] } };
const avisar = (texto: string, extra: Partial<Parameters<typeof avisoPaginasSinAbrir>[1]> = {}) =>
  avisoPaginasSinAbrir(texto, { abiertas: [], llamadas: [buscada], ...extra });

describe("urlsDe", () => {
  it("separa la URL de la puntuación y de los enlaces en Markdown", () => {
    expect(urlsDe("Ver (https://a.gov.co/x.pdf). Y [b](https://b.gov.co/y), **https://c.gov.co**")).toEqual([
      "https://a.gov.co/x.pdf", "https://b.gov.co/y", "https://c.gov.co",
    ]);
    expect(urlsDe("[https://a.gov.co/x](https://a.gov.co/x)")).toEqual(["https://a.gov.co/x"]);
  });
  it("conserva los paréntesis que son de la URL", () => {
    expect(urlsDe("(https://a.gov.co/fallo(ac).htm)")).toEqual(["https://a.gov.co/fallo(ac).htm"]);
  });
});

describe("avisoPaginasSinAbrir", () => {
  it("avisa de una página que solo salió en el buscador", () => {
    expect(avisar(`Fue el Decreto 601 (${DECRETO}).`)).toContain(DECRETO);
  });
  it("avisa de una dirección que nadie le dio", () => {
    expect(avisar("Ver https://inventada.gov.co/c-434", { llamadas: [] })).toContain("https://inventada.gov.co/c-434");
  });
  it("no avisa si la abrió, aunque la escriba distinto", () => {
    expect(avisar("Ver http://dane.gov.co/bol%20ipc.pdf#page=3", { abiertas: ["https://www.dane.gov.co/bol ipc.pdf"] })).toBeNull();
  });
  it("vale la dirección pedida aunque la lectura redirija", () => {
    const lectura = { toolName: "leer_pagina", input: { url: DECRETO }, output: { url: "https://otra.gov.co/601", texto: "" } };
    expect(avisar(DECRETO, { llamadas: [buscada, lectura] })).toBeNull();
  });
  it("una lectura fallida no cuenta como abierta", () => {
    const lectura = { toolName: "leer_pagina", input: { url: DECRETO }, output: { url: DECRETO, error: "HTTP 404" } };
    expect(avisar(DECRETO, { llamadas: [lectura] })).not.toBeNull();
  });
  it("un enlace dentro de una página leída no cuenta como abierto", () => {
    const lectura = { toolName: "leer_pagina", input: { url: "https://a.gov.co" }, output: { url: "https://a.gov.co", texto: `Ver ${DECRETO}` } };
    expect(avisar(DECRETO, { llamadas: [lectura] })).not.toBeNull();
  });
  it("no avisa de lo que trajo otra herramienta, el contexto o el equipo", () => {
    const datos = { toolName: "consultar_datos_abiertos", output: { url: DECRETO } };
    expect(avisar(DECRETO, { llamadas: [datos] })).toBeNull();
    expect(avisar(DECRETO, { leido: [`El equipo mandó ${DECRETO}`] })).toBeNull();
  });
  it("no repite el aviso de una página abierta antes, pero sí de una ya avisada", () => {
    expect(avisar(DECRETO, { anteriores: [`Según ${DECRETO}`] })).toBeNull();
    const previo = `Según ${DECRETO}`;
    expect(avisar(DECRETO, { anteriores: [`${previo}\n\n${avisar(previo)}`] })).not.toBeNull();
  });
  it("no avisa sin direcciones", () => {
    expect(avisar("Son 170 municipios")).toBeNull();
  });
});

describe("separarAvisoWeb", () => {
  it("devuelve la respuesta sin el aviso", () => {
    expect(separarAvisoWeb(`Hola\n\n${avisar(DECRETO)}`)).toEqual({ respuesta: "Hola", conAvisoWeb: true });
    expect(separarAvisoWeb("Hola")).toEqual({ respuesta: "Hola", conAvisoWeb: false });
  });
});
