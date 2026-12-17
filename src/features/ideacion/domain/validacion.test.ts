import { describe, expect, it } from "vitest";
import type { ObservacionIdea } from "@/db/schema";
import { dictamen, textoObservaciones } from "./validacion";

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
