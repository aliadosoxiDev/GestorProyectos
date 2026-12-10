import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buscarEnTextos,
  indiceParaPrompt,
  leerTramo,
  piezasConsultables,
  posicionDeTexto,
  resolverPieza,
} from "./consulta-referencia";
import { ANEXO_1, INDICE, type PiezaReferencia } from "./referencia";

const FIDUCIA_FACTIBILIDAD = { opcion: "fiducia", fase: "factibilidad" } as const;

const leer = (p: PiezaReferencia) => readFileSync(path.join(process.cwd(), "contenido/referencia", p.ruta), "utf8");

describe("índice para el prompt", () => {
  it("marca la sección del Anexo 1 de la línea del proyecto y lista las secciones", () => {
    const texto = indiceParaPrompt(INDICE, { uso: "chat", modalidad: "oxi_reconstruccion", catalogo: FIDUCIA_FACTIBILIDAD, linea: "educacion" });
    expect(texto).toContain(`${ANEXO_1}/04-educacion-publica`);
    expect(texto.match(/\[LÍNEA DEL PROYECTO\]/g)).toHaveLength(1);
    expect(texto).toMatch(/04-educacion-publica.*\[LÍNEA DEL PROYECTO\]/);
    expect(texto).toContain("manual-operativo-oxi-r");
  });

  it("la modalidad ordinaria no ve la normativa de OXI-R", () => {
    const texto = indiceParaPrompt(INDICE, { uso: "chat", modalidad: "oxi_tradicional", catalogo: FIDUCIA_FACTIBILIDAD, linea: null });
    expect(texto).not.toContain("manual-operativo-oxi-r");
    expect(texto).not.toContain("decreto-1389-2026");
    expect(texto).toContain("no tiene línea de inversión");
  });

  it("sin modalidad (chat de cartera) ve todo y dice a qué modalidad aplica cada documento", () => {
    const texto = indiceParaPrompt(INDICE, { uso: "chat", modalidad: null, catalogo: null, linea: null });
    expect(texto).toContain("manual-operativo-oxi-r");
    expect(texto).toMatch(/manual-operativo-oxi-r.*Solo aplica a Obras por Impuestos para la Reconstrucción/);
    expect(texto).not.toContain("[LÍNEA DEL PROYECTO]");
    expect(texto).not.toContain("El proyecto no tiene línea");
    expect(resolverPieza(INDICE, { uso: "chat", modalidad: null, id: "decreto-1389-2026" })).not.toBeNull();
  });

  it("marca la lista de la ART de la opción y la fase del proyecto sin ocultar las demás", () => {
    const texto = indiceParaPrompt(INDICE, {
      uso: "chat",
      modalidad: "oxi_tradicional",
      catalogo: { opcion: "convenio", fase: "prefactibilidad" },
      linea: "educacion",
    });
    expect(texto.match(/\[LISTA DEL PROYECTO\] \(unos/g)).toHaveLength(1);
    expect(texto).toMatch(/anexo-20-lista-habilitantes-prefactibilidad-convenio.*Aplica a Convenio, prefactibilidad\. \[LISTA DEL PROYECTO\]/);
    expect(texto).toMatch(/anexo-10-lista-habilitantes-factibilidad:.*Aplica a Fiducia, factibilidad\./);
    expect(texto).toContain("anexo-21-lista-habilitantes-factibilidad-convenio");
    expect(texto).toContain("anexo-7-lista-habilitantes-prefactibilidad");
    expect(texto).toContain("El proyecto va por Convenio en prefactibilidad");
  });

  it("en un proyecto OXI-R marca su lista y no muestra las listas ni los formatos del régimen ordinario", () => {
    const texto = indiceParaPrompt(INDICE, { uso: "chat", modalidad: "oxi_reconstruccion", catalogo: FIDUCIA_FACTIBILIDAD, linea: "educacion" });
    expect(texto.match(/\[LISTA DEL PROYECTO\] \(unos/g)).toHaveLength(1);
    expect(texto).toMatch(/anexo-6-oxi-r-lista-habilitantes-factibilidad:.*Aplica a factibilidad\. \[LISTA DEL PROYECTO\]/);
    expect(texto).toContain("anexo-5-oxi-r-lista-habilitantes-prefactibilidad");
    expect(texto).not.toContain("anexo-10-lista-habilitantes-factibilidad");
    expect(texto).not.toContain("carta-presentacion-factibilidad");
    expect(texto).not.toContain("[FORMATO DEL PROYECTO] (unos");
    expect(texto).toContain("Anexos 9 y 10 del Manual OXI-R");
  });

  it("en el chat de cartera no marca ninguna lista", () => {
    const texto = indiceParaPrompt(INDICE, { uso: "chat", modalidad: null, catalogo: null, linea: null });
    expect(texto).not.toContain("[LISTA DEL PROYECTO]");
    expect(texto).toMatch(/anexo-21-lista-habilitantes-factibilidad-convenio.*Solo aplica a Obras por Impuestos\. Aplica a Convenio, factibilidad\./);
    expect(texto).toMatch(/anexo-6-oxi-r-lista-habilitantes-factibilidad.*Solo aplica a Obras por Impuestos para la Reconstrucción\. Aplica a factibilidad\./);
  });

  it("marca la carta y el modelo de costos de la opción y la fase del proyecto", () => {
    const texto = indiceParaPrompt(INDICE, {
      uso: "chat",
      modalidad: "oxi_tradicional",
      catalogo: { opcion: "convenio", fase: "prefactibilidad" },
      linea: "educacion",
    });
    expect(texto).toMatch(/anexo-19-carta-prefactibilidad-convenio:.*\[FORMATO DEL PROYECTO\]/);
    expect(texto).toMatch(/anexo-23-estructura-costos-convenio:.*\[FORMATO DEL PROYECTO\]/);
    expect(texto.match(/\[FORMATO DEL PROYECTO\] \(unos/g)).toHaveLength(2);
    expect(texto).toMatch(/anexo-6-carta-prefactibilidad-fiducia:.*Aplica a Fiducia, prefactibilidad\. \(unos/);
    expect(texto).toContain("usa los marcados [FORMATO DEL PROYECTO]");
  });

  it("en el chat de cartera no marca formatos", () => {
    const cartera = indiceParaPrompt(INDICE, { uso: "chat", modalidad: null, catalogo: null, linea: null });
    expect(cartera).not.toContain("[FORMATO DEL PROYECTO]");
  });

  it("la modalidad ordinaria ve su Manual Operativo y la OXI-R no", () => {
    const ordinaria = indiceParaPrompt(INDICE, { uso: "chat", modalidad: "oxi_tradicional", catalogo: FIDUCIA_FACTIBILIDAD, linea: null });
    expect(ordinaria).toContain("manual-operativo-oxi:");
    const oxiR = indiceParaPrompt(INDICE, { uso: "chat", modalidad: "oxi_reconstruccion", catalogo: FIDUCIA_FACTIBILIDAD, linea: null });
    expect(oxiR).not.toContain("manual-operativo-oxi:");
    expect(oxiR).toContain("anexo-5-instructivo-piip");
  });

  it("es corto frente a la biblioteca", () => {
    const texto = indiceParaPrompt(INDICE, { uso: "chat", modalidad: "oxi_reconstruccion", catalogo: FIDUCIA_FACTIBILIDAD, linea: "educacion" });
    // Unos 4.000 tokens como mucho, con 36 documentos en la biblioteca.
    expect(texto.length).toBeLessThan(12_000);
  });
});

describe("resolverPieza", () => {
  it("resuelve un documento entero y una sección", () => {
    const opciones = { uso: "chat" as const, modalidad: "oxi_reconstruccion" as const };
    expect(resolverPieza(INDICE, { ...opciones, id: "decreto-1389-2026" })?.ruta).toBeTruthy();
    expect(resolverPieza(INDICE, { ...opciones, id: `${ANEXO_1}/02-energia` })?.paginas).toBeTruthy();
  });

  it("no resuelve lo que la modalidad no puede ver, ni un documento partido sin sección", () => {
    expect(resolverPieza(INDICE, { uso: "chat", modalidad: "oxi_tradicional", id: "decreto-1389-2026" })).toBeNull();
    expect(resolverPieza(INDICE, { uso: "chat", modalidad: "oxi_tradicional", id: ANEXO_1 })).toBeNull();
    expect(resolverPieza(INDICE, { uso: "chat", modalidad: "oxi_tradicional", id: "no-existe" })).toBeNull();
  });

  it("cada pieza consultable del chat tiene su texto", () => {
    const piezas = piezasConsultables(INDICE, "chat", "oxi_reconstruccion");
    expect(piezas.length).toBeGreaterThan(20);
    for (const p of piezas) expect(leer(p).length).toBeGreaterThan(0);
  });
});

describe("leerTramo", () => {
  const texto = ["[Página 3]", "1. INTRODUCCIÓN", "texto a", "Contenido ........ 9", "[Página 4]", "2. REQUISITOS", "texto b"].join("\n");

  it("lee todo si cabe, sin `siguiente`", () => {
    const l = leerTramo(texto, {});
    expect(l.texto).toBe(texto);
    expect(l.siguiente).toBeUndefined();
    expect(l.paginas).toBe("3 a 4");
  });

  it("corta en un salto de línea y dice desde dónde seguir", () => {
    const l = leerTramo(texto, { max: 30 });
    expect(l.texto.endsWith("\n")).toBe(true);
    expect(l.siguiente).toBe(l.texto.length);
    expect(l.aviso).toContain(`desde=${l.siguiente}`);
    const resto = leerTramo(texto, { desde: l.siguiente, max: 1_000 });
    expect(l.texto + resto.texto).toBe(texto);
  });

  it("empieza en el numeral pedido, sin tildes y fuera de la tabla de contenido", () => {
    const l = leerTramo(texto, { desdeTexto: "2. requisitos" });
    expect(l.texto.startsWith("2. REQUISITOS")).toBe(true);
    expect(l.paginas).toBe("4");
    expect(posicionDeTexto(texto, "contenido")).toBeNull();
  });

  it("avisa si el texto pedido no aparece y lee desde el inicio", () => {
    const l = leerTramo(texto, { desdeTexto: "9.9 no existe" });
    expect(l.texto.startsWith("[Página 3]")).toBe(true);
    expect(l.aviso).toContain("no aparece");
  });
});

describe("buscarEnTextos", () => {
  const pieza = (id: string): PiezaReferencia => ({ id, titulo: id, tipo: "normativa", version: null, paginas: null, tokens: 0, ruta: "" });

  it("encuentra sin tildes, da la página y el `desde` para leer", () => {
    const texto = ["[Página 10]", "otra cosa", "[Página 11]", "Certificado de uso del suelo expedido", "por planeación."].join("\n");
    const [r] = buscarEnTextos([{ pieza: pieza("a"), texto }], "certificado uso del suelo");
    expect(r.documento).toBe("a");
    expect(r.pagina).toBe(11);
    expect(r.fragmento).toContain("Certificado de uso del suelo");
    expect(r.fragmento).not.toContain("[Página");
    expect(texto.slice(r.desde)).toContain("Certificado");
  });

  it("no repite coincidencias del mismo tramo y respeta el máximo", () => {
    const texto = Array.from({ length: 200 }, (_, i) => `póliza de cumplimiento ${i}`).join("\n");
    const r = buscarEnTextos([{ pieza: pieza("a"), texto }], "póliza cumplimiento", 5);
    expect(r).toHaveLength(5);
    // Ninguna línea sale en dos fragmentos.
    const lineas = r.flatMap((x) => x.fragmento.split("\n"));
    expect(new Set(lineas).size).toBe(lineas.length);
  });

  it("encuentra los requisitos sectoriales reales en la biblioteca", () => {
    const piezas = piezasConsultables(INDICE, "chat", "oxi_reconstruccion");
    const r = buscarEnTextos(piezas.map((p) => ({ pieza: p, texto: leer(p) })), "infraestructura educativa");
    expect(r.length).toBeGreaterThan(0);
    expect(r.some((x) => x.documento === `${ANEXO_1}/04-educacion-publica`)).toBe(true);
  });

  it("sin palabras útiles no devuelve nada", () => {
    expect(buscarEnTextos([{ pieza: pieza("a"), texto: "de la y" }], "de la")).toEqual([]);
  });
});
