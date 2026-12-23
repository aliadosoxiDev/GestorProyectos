import { describe, expect, it } from "vitest";
import type { ObservacionIdea } from "@/db/schema";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { convieneCorregir, dictamen, seccionesVacias, textoObservaciones, textoVeredicto } from "./validacion";

const observacion = (severidad: ObservacionIdea["severidad"]): ObservacionIdea => ({
  aspecto: "evidencia",
  severidad,
  detalle: "La cifra de matrícula no tiene fuente.",
  sugerencia: "Cita el SIMAT o pásala a vacíos.",
});

describe("dictamen", () => {
  it("pasa sin observaciones", () => {
    expect(dictamen({ resumen: "Lista.", observaciones: [] }).pasa).toBe(true);
  });

  it("pasa con observaciones medias o bajas", () => {
    expect(dictamen({ resumen: "Ajustes menores.", observaciones: [observacion("media"), observacion("baja")] }).pasa).toBe(true);
  });

  it("no pasa con una observación alta, diga lo que diga el resumen", () => {
    expect(dictamen({ resumen: "Lista.", observaciones: [observacion("baja"), observacion("alta")] }).pasa).toBe(false);
  });
});

describe("textoObservaciones", () => {
  it("lleva el resumen y cada observación con su severidad y qué cambiar", () => {
    const texto = textoObservaciones(dictamen({ resumen: "Falta evidencia.", observaciones: [observacion("alta")] }));
    expect(texto).toContain("Falta evidencia.");
    expect(texto).toContain("[alta] evidencia: La cifra de matrícula no tiene fuente. Qué cambiar: Cita el SIMAT");
  });
});

describe("convieneCorregir", () => {
  it("corrige con observaciones medias aunque pase, y no con solo bajas", () => {
    const media = dictamen({ resumen: "", observaciones: [observacion("media")] });
    expect(media.pasa).toBe(true);
    expect(convieneCorregir(media)).toBe(true);
    expect(convieneCorregir(dictamen({ resumen: "", observaciones: [observacion("baja")] }))).toBe(false);
  });
});

describe("seccionesVacias", () => {
  const completo = {
    ...perfilBase,
    soportes: [{ documento: "Certificado de afectación", expide: "Gobernación", motivo: "Anexo 1" }],
    alineacion: [{ instrumento: "Plan departamental", como: "Dimensión social" }],
    vacios: ["Matrícula por confirmar con la Secretaría"],
  };

  it("señala soportes, alineación y datos por confirmar vacíos, sin impedir que pase", () => {
    const observaciones = seccionesVacias({ ...completo, soportes: [], alineacion: [], vacios: [], costoEstimado: { rango: "Por determinar en estructuración", base: "Sin cotizaciones" } });
    expect(observaciones.map((o) => o.aspecto)).toEqual(["soportes", "coherencia", "evidencia"]);
    expect(dictamen({ resumen: "", observaciones }).pasa).toBe(true);
  });

  it("no señala nada si están completas", () => expect(seccionesVacias(completo)).toEqual([]));
});

describe("textoVeredicto", () => {
  it("dice que no pasa y cuántas altas hay, aunque el resumen suene favorable", () => {
    const una = dictamen({ resumen: "La idea es viable.", observaciones: [observacion("alta"), observacion("media")] });
    expect(textoVeredicto(una)).toBe("NO PASA: 1 observación de severidad alta por resolver antes de aprobar la idea.");
    const dos = dictamen({ resumen: "", observaciones: [observacion("alta"), observacion("alta")] });
    expect(textoVeredicto(dos)).toContain("2 observaciones");
  });

  it("dice que pasa cuando solo hay medias o bajas", () => {
    expect(textoVeredicto(dictamen({ resumen: "", observaciones: [observacion("media")] }))).toMatch(/^PASA/);
  });
});
