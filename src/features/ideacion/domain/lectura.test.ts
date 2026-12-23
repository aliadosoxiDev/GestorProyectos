import { describe, expect, it } from "vitest";
import { avisoExpedienteAMedias, coberturaAlDia, coberturaDeLectura, faltaExtraer } from "./lectura";

const VERSION = 3;
const doc = (nombre: string, texto: { version: number; estado: string; caracteres: number | null } | null, referencia: string | null = null) => ({
  nombre, texto, referencia,
});
const listo = { version: VERSION, estado: "texto", caracteres: 100 };

describe("faltaExtraer", () => {
  it("cuenta los que no tienen texto o lo tienen de otra versión del extractor", () => {
    expect(faltaExtraer(doc("a", null), VERSION)).toBe(true);
    expect(faltaExtraer(doc("a", { ...listo, version: 2 }), VERSION)).toBe(true);
    expect(faltaExtraer(doc("a", listo), VERSION)).toBe(false);
  });

  it("no espera un escaneado ya procesado ni una copia de la biblioteca", () => {
    expect(faltaExtraer(doc("a", { version: VERSION, estado: "sin_texto", caracteres: null }), VERSION)).toBe(false);
    expect(faltaExtraer(doc("a", null, "Manual"), VERSION)).toBe(false);
  });
});

describe("coberturaDeLectura", () => {
  const documentos = [
    doc("completo.docx", listo),
    doc("parcial.pdf", listo),
    doc("abierto-al-vuelo.pdf", null),
    doc("pendiente.pdf", null),
    doc("escaneado.pdf", { version: VERSION, estado: "sin_texto", caracteres: null }),
    doc("sin-abrir.xlsx", listo),
    doc("omitido.docx", listo),
    doc("manual.pdf", null, "Manual Operativo"),
  ];
  const cobertura = coberturaDeLectura(
    documentos,
    { completos: ["completo.docx"], parciales: ["parcial.pdf", "abierto-al-vuelo.pdf", "escaneado.pdf"], omitidos: ["omitido.docx"] },
    VERSION,
  );

  it("separa lo que se está extrayendo de lo que no tiene texto y de lo que no se abrió", () => {
    expect(cobertura).toEqual({
      completos: ["completo.docx"],
      parciales: ["parcial.pdf", "abierto-al-vuelo.pdf"],
      sinTexto: ["escaneado.pdf"],
      enProceso: ["pendiente.pdf"],
      disponibles: ["sin-abrir.xlsx"],
      biblioteca: ["manual.pdf"],
      copias: [],
    });
  });

  it("cuenta cada documento una sola vez", () => {
    expect(Object.values(cobertura).flat()).toHaveLength(documentos.length - 1);
  });
});

describe("coberturaAlDia", () => {
  const foto = { completos: ["ficha.docx"], parciales: ["anexo.pdf"], sinTexto: ["mga.docx", "matriz.xlsx", "plano.pdf"], biblioteca: [], copias: [] };
  const conTexto = (nombre: string) => ({ nombre, estadoTexto: "texto" });
  const { cobertura, tardios } = coberturaAlDia(
    foto,
    [
      ...["ficha.docx", "anexo.pdf", "mga.docx", "matriz.xlsx", "sin-abrir.pdf", "omitido.pdf"].map(conTexto),
      { nombre: "plano.pdf", estadoTexto: "sin_texto" },
      { nombre: "nuevo.pdf" },
      { nombre: "manual.pdf", esReferencia: true },
    ],
    ["mga.docx"],
    ["omitido.pdf"],
  );

  it("usa el estado actual del texto y suma lo consultado en los hilos", () => {
    expect(cobertura).toEqual({
      completos: ["ficha.docx"],
      parciales: ["anexo.pdf", "mga.docx"],
      disponibles: ["matriz.xlsx", "sin-abrir.pdf"],
      enProceso: ["nuevo.pdf"],
      sinTexto: ["plano.pdf"],
      biblioteca: ["manual.pdf"],
      copias: [],
    });
  });

  it("señala los que quedaron listos después y Hugo no ha consultado", () => {
    expect(tardios).toEqual(["matriz.xlsx"]);
  });
});

describe("avisoExpedienteAMedias", () => {
  it("cuenta lo que falta por leer y calla cuando el expediente está completo", () => {
    expect(avisoExpedienteAMedias({ total: 170, pendientes: 0, copiando: false })).toBeNull();
    expect(avisoExpedienteAMedias({ total: 170, pendientes: 100, copiando: false })).toMatch(/^Faltan 100 de 170 documentos por leer\./);
    expect(avisoExpedienteAMedias({ total: 0, pendientes: 0, copiando: true })).toMatch(/^Siguen llegando archivos de Drive\. Si ideas/);
  });
});
