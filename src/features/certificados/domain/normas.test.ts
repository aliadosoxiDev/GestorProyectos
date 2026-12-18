import { describe, expect, it } from "vitest";
import type { CertificadoRedactado, NumeralCertificado } from "@/db/schema";
import { citadaEn, citasDeNormas, erroresDeNormas, patronDeCita } from "./normas";

const numeral = (n: Partial<NumeralCertificado>): NumeralCertificado => ({ titulo: "", parrafos: [], tabla: null, notas: [], vinetas: [], ...n });

const certificado = (c: Partial<CertificadoRedactado>): CertificadoRedactado => ({
  membrete: "[Membrete de la Alcaldía de Apía]",
  lugarYFecha: "Apía, [día] de [mes] de [año]",
  destinatario: [],
  referencia: null,
  quienCertifica: "EL ALCALDE",
  verbo: "CERTIFICO",
  verboDespuesDeFicha: true,
  introduccion: [],
  ficha: [],
  numerales: [],
  cierre: [],
  firmas: [],
  notaParaLaEntidad: "",
  ...c,
});

describe("normas citadas en el documento", () => {
  const c = certificado({
    introduccion: ["Para efectos del Decreto Legislativo 1389 de 2026 y del artículo 1 del Decreto 1261 de 2026, modificado por el Decreto 1348 de 2026."],
    numerales: [
      numeral({ titulo: "1. Tránsito.", parrafos: ["Según la Ley 1383 de 2010 y el Acuerdo No. 012 del 15 de marzo de 2016.", "El POT se adoptó por [Acuerdo No. 45 de 2000]."] }),
      numeral({ titulo: "2. Reiteración.", parrafos: ["Conforme al Decreto Legislativo 1.389 de 2026."] }),
    ],
  });

  it("saca cada norma una vez, con número y año, sin las que van entre corchetes", () => {
    expect(citasDeNormas(c).map((x) => [x.cita, x.numero, x.anio])).toEqual([
      ["Decreto Legislativo 1389 de 2026", "1389", "2026"],
      ["Decreto 1261 de 2026", "1261", "2026"],
      ["Decreto 1348 de 2026", "1348", "2026"],
      ["Ley 1383 de 2010", "1383", "2010"],
      ["Acuerdo No. 012 del 15 de marzo de 2016", "12", "2016"],
    ]);
  });

  it("reconoce la norma escrita de otra forma y no la confunde con otra", () => {
    const ley = { numero: "1819", anio: "2016" };
    expect(citadaEn(ley, ["LEY No. 1.819 del 29 de diciembre de 2016"])).toBe(true);
    expect(citadaEn(ley, ["Ley 1819 de 2017"])).toBe(false);
    expect(citadaEn(ley, ["Ley 18190 de 2016"])).toBe(false);
    expect(citadaEn({ numero: "12", anio: "2016" }, ["ACUERDO 012 DE 2016"])).toBe(true);
    expect(citadaEn({ numero: "1389", anio: null }, ["el Decreto Legislativo 1389 de 2026"])).toBe(true);
    expect(patronDeCita(ley)).not.toMatch(/[\\][dbw]/);
  });

  it("avisa de las que no tienen fuente, con dónde están", () => {
    const citas = citasDeNormas(c);
    expect(erroresDeNormas(citas, citas.map((x) => x.numero !== "1383"))).toEqual([
      'El numeral "1. Tránsito." cita "Ley 1383 de 2010", que no está en la biblioteca ni en el expediente. Quítala o déjala entre corchetes para que la entidad la confirme.',
    ]);
  });
});
