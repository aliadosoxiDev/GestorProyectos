import { describe, expect, it } from "vitest";
import { perfilBase } from "@test/fixtures/perfil-idea";
import type { MensajeIdea } from "@/db/schema";
import { ajusteDesdeCambios, aplicarCambios, camposEditados, enumerar, etiquetaCambio, revertirEdicion } from "./edicion";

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

describe("revertirEdicion", () => {
  it("devuelve cada campo a su texto anterior", () => {
    const { perfil: editado, cambios } = aplicarCambios(perfilBase, [
      { campo: "problema", indice: null, texto: "Sedes con daño estructural que las deja inservibles" },
      { campo: "causas", indice: 2, texto: "El municipio no tiene recursos para repararlas" },
    ]);
    const { perfil, revertidos } = revertirEdicion(editado, cambios);
    expect(perfil).toEqual(perfilBase);
    expect(revertidos).toEqual(cambios);
  });

  it("no toca un campo que se volvió a cambiar después", () => {
    const primera = aplicarCambios(perfilBase, [
      { campo: "problema", indice: null, texto: "Sedes con daño estructural que las deja inservibles" },
      { campo: "resumen", indice: null, texto: "Se reparan las sedes para que vuelvan las clases." },
    ]);
    const segunda = aplicarCambios(primera.perfil, [{ campo: "problema", indice: null, texto: "Sedes inseguras para las clases presenciales" }]);
    const { perfil, revertidos } = revertirEdicion(segunda.perfil, primera.cambios);
    expect(perfil.problema).toBe("Sedes inseguras para las clases presenciales");
    expect(perfil.resumen).toBe(perfilBase.resumen);
    expect(revertidos.map((c) => c.campo)).toEqual(["resumen"]);
  });
});

describe("camposEditados", () => {
  const hugo = (edicion: MensajeIdea["edicion"], deshecha?: MensajeIdea["deshecha"]): MensajeIdea => ({
    id: crypto.randomUUID(),
    de: "hugo",
    texto: "Listo.",
    en: "2026-12-10T17:00:00Z",
    autor: null,
    ajuste: null,
    edicion,
    deshecha,
  });

  it("lista los campos que siguen cambiados, sin repetir y sin los deshechos", () => {
    const conversacion = [
      hugo([{ campo: "problema", indice: null, antes: "a", despues: "b" }]),
      hugo([{ campo: "causas", indice: 2, antes: "a", despues: "b" }], { en: "2026-12-10T17:05:00Z", por: "u" }),
      hugo([
        { campo: "problema", indice: null, antes: "b", despues: "c" },
        { campo: "efectos", indice: 1, antes: "a", despues: "b" },
      ]),
    ];
    expect(camposEditados(conversacion)).toEqual(["Problema central", "Efecto 1"]);
  });
});

describe("enumerar", () => {
  it("une con comas y la última con y", () => {
    expect(enumerar([])).toBe("");
    expect(enumerar(["Nombre"])).toBe("Nombre");
    expect(enumerar(["Nombre", "Resumen", "Causa 2"])).toBe("Nombre, Resumen y Causa 2");
  });
});
