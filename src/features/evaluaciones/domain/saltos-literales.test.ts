import { describe, expect, it } from "vitest";
import { corregirSaltosLiterales, corregirSalidaEvaluador } from "./saltos-literales";

describe("corregirSaltosLiterales", () => {
  it("convierte los \\n literales en saltos de línea", () => {
    expect(corregirSaltosLiterales("Señores\\nGOBERNACIÓN\\r\\n\\nRef.:\\tSolicitud")).toBe(
      "Señores\nGOBERNACIÓN\n\nRef.:\tSolicitud",
    );
  });

  it("deja igual un texto con saltos reales", () => {
    expect(corregirSaltosLiterales("Señores\nGOBERNACIÓN")).toBe("Señores\nGOBERNACIÓN");
  });

  it("corrige la carta, el resumen, los riesgos y los resultados", () => {
    const salida = corregirSalidaEvaluador({
      resumen: "a\\nb",
      riesgos: [{ codigo: "R01", severidad: "media", descripcion: "c\\nd" }],
      resultados: [
        {
          codigo: "R01",
          comprobaciones: [{ id: "R01.1", respuesta: "no", evidencia: "k\\nl" }],
          veredicto: "parcial",
          justificacion: "e\\nf",
          documentosSoporte: [],
          accionRequerida: "g\\nh",
        },
      ],
      cartaSolicitud: "i\\nj",
    });
    expect(salida).toEqual({
      resumen: "a\nb",
      riesgos: [{ codigo: "R01", severidad: "media", descripcion: "c\nd" }],
      resultados: [
        {
          codigo: "R01",
          comprobaciones: [{ id: "R01.1", respuesta: "no", evidencia: "k\nl" }],
          veredicto: "parcial",
          justificacion: "e\nf",
          documentosSoporte: [],
          accionRequerida: "g\nh",
        },
      ],
      cartaSolicitud: "i\nj",
    });
  });
});
