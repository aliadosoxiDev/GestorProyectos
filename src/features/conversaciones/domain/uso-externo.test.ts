import { describe, expect, it } from "vitest";
import { pasajesInternos } from "./uso-externo";

describe("pasajesInternos", () => {
  it("encuentra lo que se filtró en el informe para la secretaría", () => {
    const textos = [
      "La gerencia debe quedar fortalecida en equipo. Este comentario es interno y no va al documento técnico.",
      "Hugo, en Estructuración",
      "Botón Aprobar en el chat de Estructuración",
      "Documentos del proyecto vial cargados por error",
    ];
    for (const t of textos) expect(pasajesInternos([t]), t).not.toHaveLength(0);
  });

  it("deja pasar nombres propios y textos corrientes", () => {
    expect(
      pasajesInternos([
        "Institución Educativa Víctor Hugo",
        "Firma: Hugo Pérez",
        "Control interno de la entidad",
        "Fortalecimiento del entorno institucional",
        "La gerencia del proyecto coordina la ejecución.",
      ]),
    ).toEqual([]);
  });
});
