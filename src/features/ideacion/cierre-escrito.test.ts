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

  it("quita el cierre escrito como JSON, con o sin bloque de código", () => {
    const json = '{\n  "tipo": "ajuste",\n  "ajuste": "Rehacer el perfil",\n  "opciones": null\n}';
    expect(sinCierreEscrito(`Listo.\n\n\`\`\`json\n${json}\n\`\`\``)).toBe("Listo.");
    expect(sinCierreEscrito(`Listo.\n\n${json}`)).toBe("Listo.");
    expect(sinCierreEscrito('Listo.\n{"tipo": "ajuste", "ajuste": "x"}')).toBe("Listo.");
  });

  it("no deja asomar el JSON mientras llega", () => {
    const completo = 'Listo.\n\n```json\n{\n  "tipo": "ajuste"';
    for (const parcial of ["Listo.\n\n```", "Listo.\n\n```json", "Listo.\n\n```json\n{", completo]) {
      expect(sinCierreEscrito(parcial)).toBe("Listo.");
    }
  });

  it("conserva un bloque de código que es parte de la respuesta", () => {
    const texto = "Así queda:\n\n```\nA | B\n```";
    expect(sinCierreEscrito(texto)).toBe(texto);
  });
});
