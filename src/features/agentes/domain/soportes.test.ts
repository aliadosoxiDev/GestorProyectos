import { describe, expect, it } from "vitest";
import { cotejarSoportes, ubicarCita } from "./soportes";

const documento = "Acta de entrega.pdf";
const fragmento = "Se entregaron 45 equipos";
const lecturas = [{ documento, texto: "Se entregaron\n45 equipos el viernes.", paginas: "4 a 5" }];

describe("soportes de una corrección", () => {
  it.each(["cumple", "parcial", "no_aplica"] as const)("exige evidencia para %s", (veredicto) => {
    expect(cotejarSoportes(veredicto, [], lecturas)).toHaveProperty("error");
  });

  it("admite un incumplimiento por ausencia de soporte", () => {
    expect(cotejarSoportes("no_cumple", [], [])).toEqual({ documentos: [], referencias: [] });
  });

  it("rechaza documentos sin leer, nombres parciales, cifras alteradas y citas vacías", () => {
    expect(cotejarSoportes("cumple", [{ documento, fragmento }], [])).toHaveProperty("error");
    for (const cita of [{ documento: "Acta", fragmento }, { documento, fragmento: "Se entregaron 46 equipos" }, { documento, fragmento: "   " }]) {
      expect(cotejarSoportes("cumple", [{ documento, fragmento }, cita], lecturas)).toHaveProperty("error");
    }
  });

  it("tolera ligaduras, guiones de fin de línea, guiones blandos y comillas tipográficas del PDF", () => {
    const pdf = [{ documento, texto: "La certiﬁcación del rector indica que los equi-\npos se instala\u00ADron en la “sede principal”.", paginas: null }];
    for (const fragmento of ["La certificación del rector", "que los equipos se instalaron", 'en la "sede principal"']) {
      expect(cotejarSoportes("cumple", [{ documento, fragmento }], pdf)).not.toHaveProperty("error");
    }
  });

  it("dice qué cita falló y por qué", () => {
    const otro = cotejarSoportes("cumple", [{ documento: "Otro.pdf", fragmento }], lecturas);
    expect(otro).toMatchObject({ error: expect.stringContaining('"Otro.pdf" no se leyó') });
    const alterada = cotejarSoportes("cumple", [{ documento, fragmento: "Se entregaron 46 equipos" }], lecturas);
    expect(alterada).toMatchObject({ error: expect.stringContaining("«Se entregaron 46 equipos»") });
  });

  it("acepta saltos de línea y conserva el rango leído", () => {
    expect(cotejarSoportes("cumple", [{ documento, fragmento }], lecturas)).toEqual({
      documentos: [documento],
      referencias: ["Acta de entrega.pdf (lectura de pág. 4 a 5), «Se entregaron 45 equipos»"],
    });
  });
});

describe("ubicarCita", () => {
  const texto = "[Página 3]\nCertificación de matrícula.\n[Página 4]\nLa sede principal tiene 387 estudiantes matriculados.";
  const leidas = [{ documento: "Certificación.pdf", texto, paginas: "3 a 4" }];

  it("da la página de la marca anterior a la cita", () => {
    expect(ubicarCita("Certificación.pdf", "tiene 387 estudiantes matriculados", leidas)).toEqual({ fragmento: "tiene 387 estudiantes matriculados", pagina: 4 });
    expect(ubicarCita("Certificación.pdf", "Certificación de matrícula", leidas)).toMatchObject({ pagina: 3 });
  });

  it("sin marcas, la primera página de la lectura", () => {
    expect(ubicarCita("Acta de entrega.pdf", "Se entregaron 45 equipos", lecturas)).toMatchObject({ pagina: 4 });
  });

  it("rechaza lo que no se leyó o no está", () => {
    expect(ubicarCita("Otro.pdf", "tiene 387 estudiantes", leidas)).toHaveProperty("error");
    expect(ubicarCita("Certificación.pdf", "tiene 390 estudiantes", leidas)).toHaveProperty("error");
    expect(ubicarCita("Certificación.pdf", "387", leidas)).toHaveProperty("error");
  });
});
