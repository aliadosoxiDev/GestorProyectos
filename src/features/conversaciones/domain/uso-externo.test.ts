import { describe, expect, it } from "vitest";
import { pasajesInternos, pasajesSinResolver, referenciasInternas } from "./uso-externo";

describe("pasajesInternos", () => {
  it("encuentra lo que se filtró en el informe para la secretaría", () => {
    const textos = [
      "La gerencia debe quedar fortalecida en equipo. Este comentario es interno y no va al documento técnico.",
      "Hugo, en Estructuración",
      "Botón Aprobar en el chat de Estructuración",
      "Documentos del proyecto vial cargados por error",
      "Estudio de mercado interno. 1 de enero de 2027.",
      "Documento interno del equipo para revisión.",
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
        "Incluye revisión del documento interno de calidad del proveedor.",
        "Plan de manejo interno de residuos sólidos de obra.",
        "Demora en el estudio interno de suelos y geotecnia.",
        "Falla en el archivo interno de la entidad territorial.",
      ]),
    ).toEqual([]);
  });
});

describe("pasajesSinResolver", () => {
  it("separa un dato sin cerrar del espacio que llena quien recibe", () => {
    expect(pasajesSinResolver(["Forma de pago: por definir con el SENA.", "Correo: [por definir]. El valor queda por conciliar.", "Mínimo 114 [por confirmar con el alcance vigente]"])).toHaveLength(3);
    expect(pasajesSinResolver(["A más tardar el [fecha por definir].", "44 sedes por validar", "Definir el alcance", "Por definir"])).toEqual([]);
  });
});

describe("referenciasInternas", () => {
  it("reconoce el código de un archivo solo si está en el expediente", () => {
    const texto = ["Se tomó de la cotización 06a."];
    expect(referenciasInternas(texto, ["SENA/06a. Cotización.pdf"])).toHaveLength(1);
    expect(referenciasInternas(texto, ["06. Cotización.pdf", "2026 Informe.pdf"])).toEqual([]);
  });
});
