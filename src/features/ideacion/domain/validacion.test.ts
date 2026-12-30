import { describe, expect, it } from "vitest";
import type { ObservacionIdea, PerfilIdea } from "@/db/schema";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { observacionesDePuntos } from "../schemas";
import { convieneCorregir, dictamen, dotacionEnPrefactibilidad, observacionesDeRevision, reconstruccionSinAcreditar, seccionesVacias, sinRepetirRevision, textoElementos, textoObservaciones, textoVeredicto } from "./validacion";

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

describe("resumenCoherente", () => {
  const con = (resumen: string, ...o: ObservacionIdea[]) => dictamen({ resumen, observaciones: o }).resumen;

  it("quita la frase que niega una observación que sí está", () => {
    expect(con("La modalidad es la correcta. No hay observaciones de severidad alta ni media.", observacion("media"))).toBe("La modalidad es la correcta.");
    expect(con("La idea está lista y no hay observaciones. Puede seguir.", observacion("baja"))).toBe("La idea está lista. Puede seguir.");
    expect(con("Sin observaciones.", observacion("media"))).toBe("El validador dejó observaciones por revisar.");
  });

  it("deja la frase que es cierta", () => {
    for (const resumen of ["Lista. No hay observaciones de severidad alta.", "Lista, sin observaciones graves."]) {
      expect(con(resumen, observacion("media"))).toBe(resumen);
    }
    expect(con("Lista. No hay observaciones.")).toBe("Lista. No hay observaciones.");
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

describe("dotacionEnPrefactibilidad", () => {
  const con = (cambios: Partial<PerfilIdea["clasificacion"]>, rango = "$2.723.910.000 a $2.804.250.000", base = "Tres cotizaciones"): PerfilIdea => ({
    ...perfilBase,
    costoEstimado: { rango, base },
    clasificacion: { ...perfilBase.clasificacion, tipoIntervencion: "dotacion", fase: "prefactibilidad", ...cambios },
  });

  it("pide factibilidad para una dotación cotizada, y hace que el ideador corrija", () => {
    const observaciones = dotacionEnPrefactibilidad(con({}), null);
    expect(observaciones).toHaveLength(1);
    expect(convieneCorregir(dictamen({ resumen: "", observaciones }))).toBe(true);
  });

  it("no reabre la fase que eligió el equipo ni aplica a obra, a factibilidad o sin cotizaciones", () => {
    expect(dotacionEnPrefactibilidad(con({}), "prefactibilidad")).toEqual([]);
    expect(dotacionEnPrefactibilidad(con({ tipoIntervencion: "obra_dotacion" }), null)).toEqual([]);
    expect(dotacionEnPrefactibilidad(con({ fase: "factibilidad" }), null)).toEqual([]);
    expect(dotacionEnPrefactibilidad(con({}, "Por determinar en estructuración"), null)).toEqual([]);
    expect(dotacionEnPrefactibilidad(con({}, undefined, "Precios de proyectos similares"), null)).toEqual([]);
  });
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

describe("observacionesDeRevision", () => {
  const perfil = { ...perfilBase, causas: ["Mobiliario insuficiente", "Sin inventario"], efectos: ["Sedes sin mobiliario", "Menor permanencia"], objetivosEspecificos: ["Dotar"] };
  const bien = { razon: "", sugerencia: null };
  const causa = { etiqueta: "C1", esDirecta: true, tieneObjetivo: true, objetivo: "O1", ...bien };
  const efecto = { etiqueta: "E2", esConsecuencia: true, repite: false, repiteCausa: "ninguna", ...bien };

  it("no observa los elementos que cumplen ni etiquetas que no existen", () => {
    expect(observacionesDeRevision({ causas: [causa, { ...causa, etiqueta: "C9", esDirecta: false }], efectos: [efecto] }, perfil)).toEqual([]);
  });

  it("observa la causa indirecta, la que no tiene objetivo y el efecto que repite una causa o no es consecuencia", () => {
    const observaciones = observacionesDeRevision(
      {
        causas: [{ ...causa, tieneObjetivo: false, objetivo: "ninguno" }, { ...causa, etiqueta: "C2", esDirecta: false, razon: "El proyecto no entrega el inventario." }],
        efectos: [{ ...efecto, etiqueta: "E1", repite: true, repiteCausa: "C1" }, { ...efecto, esConsecuencia: false }],
      },
      perfil,
    );
    expect(observaciones.map((o) => o.detalle)).toEqual([
      "Ningún objetivo específico ataca la causa 1.",
      "La causa 2 no es una causa directa del problema. El proyecto no entrega el inventario.",
      "El efecto 1 repite la causa 1.",
      "El efecto 2 no es una consecuencia del problema.",
    ]);
    expect(observaciones.every((o) => o.severidad === "media" && o.sugerencia)).toBe(true);
  });

  it("no marca una causa si el modelo se contradice sobre su objetivo", () => {
    expect(observacionesDeRevision({ causas: [{ ...causa, objetivo: "ninguno" }], efectos: [] }, perfil)).toEqual([]);
  });

  it("no marca un efecto si el modelo dice que no repite aunque nombre una causa", () => {
    expect(observacionesDeRevision({ causas: [], efectos: [{ ...efecto, repiteCausa: "C1" }] }, perfil)).toEqual([]);
  });
});

describe("reconstruccionSinAcreditar", () => {
  const con = (documento: string, modalidad: PerfilIdea["clasificacion"]["modalidad"] = "oxi_reconstruccion", motivo = "Anexo 1") =>
    reconstruccionSinAcreditar({ ...perfilBase, clasificacion: { ...perfilBase.clasificacion, modalidad }, soportes: [{ documento, expide: "Entidad", motivo }] }, null);

  it("pide la certificación de afectación solo en Reconstrucción y si ningún soporte la trae", () => {
    expect(con("Consolidado de habitabilidad por sede")).toMatchObject([{ aspecto: "soportes", severidad: "media" }]);
    expect(con("Número de estudiantes de sedes afectadas que recibió cada sede")).toHaveLength(1);
    expect(con("Certificación de afectación por sede")).toEqual([]);
    expect(con("Acta de evaluación de daños")).toEqual([]);
    expect(con("Certificación por sede", undefined, "Acredita la afectación")).toEqual([]);
    expect(con("Inventario", "oxi_tradicional")).toEqual([]);
  });
});

describe("observacionesDePuntos", () => {
  it("vuelve observación cada falla con el punto donde salió", () => {
    const punto = { razon: "Está bien.", fallas: [] };
    const falla = { severidad: "alta" as const, detalle: "Dice que todos son PDET.", sugerencia: "Corrígelo." };
    const puntos = { problema: punto, coherencia: punto, territorio: { ...punto, fallas: [falla] }, clasificacion: punto, evidencia: punto, soportes: punto, alcance: { ...punto, componentes: [] } };
    expect(observacionesDePuntos(puntos)).toEqual([{ aspecto: "territorio", ...falla }]);
  });
});

describe("textoElementos y sinRepetirRevision", () => {
  it("numera los elementos desde 1", () => {
    const texto = textoElementos({ ...perfilBase, causas: ["A", "B"] });
    expect(texto).toContain("C1: A\nC2: B\nE1:");
  });

  it("avisa del efecto escrito con las palabras de una causa", () => {
    const texto = textoElementos({
      ...perfilBase,
      causas: ["Sedes sin mobiliario suficiente para la matrícula que reciben, en las que absorben estudiantes de sedes no habitables"],
      efectos: ["Sobrecarga de las sedes habitables que absorben matrícula desplazada sin mobiliario", "Pérdida de horas de clase y menor permanencia escolar"],
    });
    expect(texto).toContain("E1 usa casi las mismas palabras que C1");
    expect(texto).not.toContain("E2 usa");
  });

  it("quita la observación que repite un elemento ya observado, pero no una alta ni otra", () => {
    const revision = [{ ...observacion("media"), aspecto: "problema", detalle: "El efecto 3 repite la causa 1." }];
    const repetida = { ...observacion("media"), aspecto: "problema", detalle: "El efecto 3 copia la primera causa." };
    const alta = { ...repetida, severidad: "alta" as const };
    const otra = { ...repetida, detalle: "El efecto 2 no tiene sustento." };
    expect(sinRepetirRevision([repetida, alta, otra, observacion("media")], revision)).toEqual([alta, otra, observacion("media")]);
  });
});
