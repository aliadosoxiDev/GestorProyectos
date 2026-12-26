import { describe, expect, it } from "vitest";
import type { CertificadoRedactado, NumeralCertificado } from "@/db/schema";
import { tipoCertificado } from "./catalogo";
import { detectorDeBlancos, erroresDeEstructura, poblacionSinLlenar, sinConfirmar } from "./estructura";

const numeral = (titulo: string, parrafo = "Que el proyecto no tiene otras fuentes."): NumeralCertificado => ({ titulo, parrafos: parrafo ? [parrafo] : [], tabla: null, notas: [], vinetas: [] });
const con = (verbo: string, numerales: NumeralCertificado[]) => ({ verbo, numerales }) as CertificadoRedactado;
const alcalde = tipoCertificado("alcalde")!;
const completo = [numeral("1. Financiación"), numeral("2. Servicios públicos"), numeral("3. Sostenibilidad")];

describe("estructura del documento", () => {
  it("acepta el documento completo", () => {
    expect(erroresDeEstructura(con("CERTIFICO:", completo), alcalde)).toEqual([]);
  });

  it("no cuenta los numerales en blanco, tengan título o no", () => {
    const errores = erroresDeEstructura(con("CERTIFICO", [completo[0], numeral("2. Servicios públicos", ""), numeral("", "")]), alcalde);
    expect(errores).toEqual([expect.stringContaining("trae 1 numerales con texto y lleva 3")]);
  });

  it("encuentra las notas internas puestas como numeral y el verbo que falta", () => {
    const errores = erroresDeEstructura(con("", [...completo, numeral("Nota para la entidad")]), alcalde).join(" ");
    expect(errores).toMatch(/notas internas/);
    expect(errores).toMatch(/Falta el verbo/);
    const trasLaFirma = { ...con("CERTIFICO", completo), despuesDeFirma: [numeral("Nota para la entidad (no forma parte del certificado)")] };
    expect(erroresDeEstructura(trasLaFirma, alcalde)).toEqual([expect.stringMatching(/notas internas/)]);
  });

  it("una solicitud de cotización no lleva verbo", () => {
    expect(erroresDeEstructura(con("", []), tipoCertificado("cotizacion")!)).toEqual([]);
  });
});

describe("población étnica", () => {
  const tabla = (indigenas: string) => con("HACEN CONSTAR QUE", [{ ...numeral("3."), tabla: { columnas: ["Establecimiento", "Estudiantes indígenas"], filas: [["IE DACHI DRUA", indigenas]] } }]);
  it("avisa si la columna quedó en blanco y la acepta con cifras", () => {
    expect(poblacionSinLlenar(tabla("[ ]"))).toEqual([expect.stringContaining("deja en blanco Estudiantes indígenas")]);
    expect(poblacionSinLlenar(tabla("925"))).toEqual([]);
  });
});

describe("respuesta en blanco", () => {
  it("se detecta aunque los espacios lleguen por partes, y el texto reinicia la cuenta", () => {
    const enBlanco = detectorDeBlancos(10);
    expect(enBlanco('{"a": 1,\n    ')).toBe(false);
    expect(enBlanco('"b": 2}   ')).toBe(false);
    expect(enBlanco("\n   ")).toBe(false);
    expect(enBlanco("    ")).toBe(true);
  });
});

it("pide confirmar el riesgo no mitigable si se afirma sin corchetes", () => {
  const planeacion = (parrafo: string) => sinConfirmar(con("CERTIFICA", [numeral("1. Riesgo no mitigable", parrafo)]), "planeacion");
  expect(planeacion("Las sedes no están en zona de alto riesgo no mitigable.")).toEqual([expect.stringContaining("los estudios de amenaza y riesgo")]);
  expect(planeacion("Las sedes no están en zona de alto riesgo no mitigable [confirmar con los estudios de cada municipio antes de firmar].")).toEqual([]);
  expect(sinConfirmar(con("CERTIFICA", [numeral("1. Riesgo")]), "unico")).toEqual([]);
});

it("no pide confirmar el riesgo si cita el acuerdo de cada municipio", () => {
  const planeacion = (parrafo: string, municipios: number) => sinConfirmar(con("CERTIFICA", [numeral("1. Riesgo no mitigable", parrafo)]), "planeacion", municipios);
  const uno = "Según los estudios de amenaza adoptados por el Acuerdo 12 de 2020, las sedes no están en riesgo no mitigable.";
  expect(planeacion(uno, 1)).toEqual([]);
  expect(planeacion(uno, 2)).toHaveLength(1);
  expect(planeacion(uno.replace("Acuerdo 12 de 2020", "Decreto 1807 de 2014"), 1)).toHaveLength(1);
  expect(planeacion(uno.replace("Acuerdo 12 de 2020", "[Acuerdo 12 de 2020]"), 1)).toHaveLength(1);
});
