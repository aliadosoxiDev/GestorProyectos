import { describe, expect, it } from "vitest";
import {
  aPartes,
  errorDeContexto,
  ExpedienteDemasiadoGrandeError,
  recortarTexto,
  resumirCsv,
} from "./partes-documento";

const textoDe = (partes: ReturnType<typeof aPartes>) => (partes[1] as { text: string }).text;

describe("recortarTexto", () => {
  it("deja intacto un texto corto", () => {
    expect(recortarTexto("a,b\n1,2", 100)).toBe("a,b\n1,2");
  });

  it("corta en un salto de línea y avisa cuánto se mostró", () => {
    const texto = Array.from({ length: 100 }, (_, i) => `fila ${i}`).join("\n");
    const recortado = recortarTexto(texto, 50);
    const [contenido] = recortado.split("\n[Documento");
    expect(contenido.startsWith("fila 0\nfila 1")).toBe(true);
    expect(contenido.endsWith("\n")).toBe(false);
    expect(recortado).toMatch(/Documento recortado: se muestran \d+ de 100 líneas/);
  });
});

describe("resumirCsv", () => {
  it("deja completo un CSV con pocas filas", () => {
    expect(resumirCsv("a,b\n1,2\n3,4\n")).toBe("a,b\n1,2\n3,4");
  });

  it("resume un CSV largo con conteo, columnas y muestra", () => {
    const csv = "codigo;nombre;valor\r\n" + Array.from({ length: 5000 }, (_, i) => `${i};x;1`).join("\r\n");
    const resumen = resumirCsv(csv, 3);
    expect(resumen).toContain("5.000 filas de datos y 3 columnas (codigo, nombre, valor)");
    expect(resumen).toContain("codigo;nombre;valor\n0;x;1\n1;x;1\n2;x;1");
    expect(resumen).not.toContain("3;x;1");
  });
});

describe("aPartes", () => {
  it("resume un CSV aunque llegue con otro tipo MIME", () => {
    const csv = "col\n" + "1234567890\n".repeat(200_000);
    const partes = aPartes({
      nombre: "datos.CSV",
      mimeType: "application/vnd.ms-excel",
      contenido: new TextEncoder().encode(csv),
    });
    expect(textoDe(partes)).toContain("200.000 filas de datos");
    expect(textoDe(partes).length).toBeLessThan(2_000);
  });

  it("recorta un TXT enorme", () => {
    const txt = "línea de texto\n".repeat(100_000);
    const partes = aPartes({ nombre: "notas.txt", mimeType: "text/plain", contenido: new TextEncoder().encode(txt) });
    expect(textoDe(partes).length).toBeLessThan(51_000);
    expect(textoDe(partes)).toContain("Documento recortado");
  });
});

describe("errorDeContexto", () => {
  it("traduce el error de ventana de contexto", () => {
    const err = errorDeContexto(
      new Error("prompt exceeds the context window: 907916 tokens > 167920 maximum input tokens"),
      "una evaluación",
    );
    expect(err).toBeInstanceOf(ExpedienteDemasiadoGrandeError);
    expect(err?.message).toContain("no cabe en una evaluación");
  });

  it("ignora otros errores", () => {
    expect(errorDeContexto(new Error("rate limit"), "el chat")).toBeNull();
  });
});
