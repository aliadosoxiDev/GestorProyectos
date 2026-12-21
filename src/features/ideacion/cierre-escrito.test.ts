import { describe, expect, it } from "vitest";
import { sinCierreEscrito } from "./cierre-escrito";

describe("sinCierreEscrito", () => {
  it("quita los campos del cierre que el modelo escribió al final", () => {
    const texto = [
      "Lista la ficha para Hitachi, en PDF.",
      "",
      "opciones:",
      '- {"etiqueta": "Versión Word", "mensaje": "Genérame el Word."}',
      "",
      "tipo: null",
      "ajuste: null",
      "hallazgos: null",
    ].join("\n");
    expect(sinCierreEscrito(texto)).toBe("Lista la ficha para Hitachi, en PDF.");
  });

  it("reconoce los campos en negrita o entre comillas", () => {
    expect(sinCierreEscrito('Listo.\n\n**Opciones**: ninguna\n"hallazgos": []')).toBe("Listo.");
  });

  it("conserva una línea de opciones que es parte de la respuesta", () => {
    const texto = "Opciones: subir el logo o dejar solo el de Aliados.\n\nDime cuál prefieres.";
    expect(sinCierreEscrito(texto)).toBe(texto);
  });
});
