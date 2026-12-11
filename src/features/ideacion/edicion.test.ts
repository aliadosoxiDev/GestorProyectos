import { describe, expect, it } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { ajusteDesdeCambios, aplicarCambios, etiquetaCambio } from "./edicion";

describe("aplicarCambios", () => {
  it("reescribe campos de texto y guarda el antes y el después", () => {
    const { perfil, cambios } = aplicarCambios(perfilBase, [
      { campo: "problema", indice: null, texto: "  Sedes con daño estructural que las deja inservibles  " },
      { campo: "justificacion", indice: null, texto: "Reconstrucción por el sismo del 10 de agosto." },
    ]);
    expect(perfil.problema).toBe("Sedes con daño estructural que las deja inservibles");
    expect(perfil.clasificacion.justificacion).toBe("Reconstrucción por el sismo del 10 de agosto.");
    expect(perfil.objetivoGeneral).toBe(perfilBase.objetivoGeneral);
    expect(cambios).toEqual([
      { campo: "problema", indice: null, antes: perfilBase.problema, despues: "Sedes con daño estructural que las deja inservibles" },
      { campo: "justificacion", indice: null, antes: perfilBase.clasificacion.justificacion, despues: "Reconstrucción por el sismo del 10 de agosto." },
    ]);
  });

  it("reescribe un elemento de una lista por su posición desde 1", () => {
    const { perfil, cambios } = aplicarCambios(perfilBase, [
      { campo: "efectos", indice: 2, texto: "Hacinamiento en las sedes que reciben estudiantes" },
      { campo: "productos", indice: 1, texto: "Sedes reparadas y reforzadas" },
    ]);
    expect(perfil.efectos).toEqual([perfilBase.efectos[0], "Hacinamiento en las sedes que reciben estudiantes"]);
    expect(perfil.alternativa.productos).toEqual(["Sedes reparadas y reforzadas"]);
    expect(cambios.map((c) => etiquetaCambio(c.campo, c.indice))).toEqual(["Efecto 2", "Producto 1"]);
  });

  it("descarta posiciones que no existen, textos iguales y textos sin contenido", () => {
    const { perfil, cambios } = aplicarCambios(perfilBase, [
      { campo: "causas", indice: 5, texto: "Una causa nueva que no existe" },
      { campo: "causas", indice: null, texto: "Sin posición en una lista" },
      { campo: "nombre", indice: null, texto: perfilBase.nombre },
      { campo: "problema", indice: null, texto: "problema_central" },
      { campo: "objetivoGeneral", indice: null, texto: "Restablecer" },
    ]);
    expect(cambios).toEqual([]);
    expect(perfil).toEqual(perfilBase);
  });

  it("no pone un vínculo con la emergencia donde no lo había", () => {
    const { cambios } = aplicarCambios({ ...perfilBase, vinculoEmergencia: null }, [
      { campo: "vinculoEmergencia", indice: null, texto: "Responde a la ola invernal de 2026." },
    ]);
    expect(cambios).toEqual([]);
  });

  it("si un campo se reescribe dos veces, queda el último texto con el antes original", () => {
    const { perfil, cambios } = aplicarCambios(perfilBase, [
      { campo: "resumen", indice: null, texto: "Primera redacción del resumen nuevo." },
      { campo: "resumen", indice: null, texto: "Segunda redacción del resumen nuevo." },
    ]);
    expect(perfil.resumen).toBe("Segunda redacción del resumen nuevo.");
    expect(cambios).toEqual([{ campo: "resumen", indice: null, antes: perfilBase.resumen, despues: "Segunda redacción del resumen nuevo." }]);
  });
});

describe("ajusteDesdeCambios", () => {
  it("pide usar los textos tal cual en la nueva versión", () => {
    const texto = ajusteDesdeCambios([{ campo: "causas", indice: 1, texto: "Daño estructural de las sedes" }]);
    expect(texto).toContain("tal cual");
    expect(texto).toContain("- Causa 1: «Daño estructural de las sedes»");
  });
});
