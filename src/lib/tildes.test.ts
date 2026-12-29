import { describe, expect, it } from "vitest";
import { aplicarCorreccion, conTextos, mismaPalabra, palabrasSinTilde, textosPorCorregir, tildesSeguras } from "./tildes";

// Tal como salió en producción el 2026-12-29.
const MALO = "Este prepliego fija el alcance, las cantidades y las areas de los estudios y disenios que se cotizaran para el proyecto. Valor total por item.";
const BUENO = "Este prepliego fija el alcance, las cantidades y las áreas de los estudios y diseños que se cotizarán para el proyecto. Valor total por ítem.";

describe("reconocer un texto sin tildes", () => {
  it("encuentra las palabras que siempre llevan tilde o eñe", () => {
    expect(palabrasSinTilde(MALO)).toEqual(["areas", "disenios", "item"]);
    expect(palabrasSinTilde("Objeto y regla de comparacion")).toEqual(["comparacion"]);
  });

  it("no se confunde con un texto bien escrito, un archivo, un código, un plural ni las mayúsculas de la fuente", () => {
    expect(palabrasSinTilde(BUENO)).toEqual([]);
    expect(palabrasSinTilde("Las cotizaciones y versiones de Cotizacion.xlsx, tr_cotizacion-v2 y https://sena.edu.co/gestion, INSTITUCION EDUCATIVA")).toEqual([]);
  });

  it("con muchas malas revisa también los textos que no tienen ninguna tilde", () => {
    const ambiguo = "El dato esta en el cuadro mas reciente";
    expect(textosPorCorregir([MALO, ambiguo, "9.194,71", "Ya está bien"])).toEqual([MALO, ambiguo]);
    expect(textosPorCorregir(["Una comparacion", ambiguo])).toEqual(["Una comparacion"]);
  });
});

describe("aceptar solo tildes y eñes", () => {
  it("toma la corrección completa", () => {
    expect(aplicarCorreccion(MALO, BUENO)).toBe(BUENO);
    expect(aplicarCorreccion("el dano del sismo **mas** fuerte", "el daño del sismo **más** fuerte")).toBe("el daño del sismo **más** fuerte");
  });

  it("deja como estaban las cifras, los signos y las palabras que el corrector cambió", () => {
    expect(aplicarCorreccion("Son 5.500 m2 de area, segun el [acta]", "Son 6.500 m2 de área según el acta")).toBe("Son 5.500 m2 de área, según el [acta]");
    expect(aplicarCorreccion("La construccion inicia", "La edificación inicia")).toBe("La construccion inicia");
    expect(aplicarCorreccion("Areas CDTII.261210.xlsx y gestion.pdf", "Áreas CDTII.261210.xlsx y gestión.pdf")).toBe("Áreas CDTII.261210.xlsx y gestion.pdf");
  });

  it("rechaza la que agrega o quita palabras", () => {
    expect(aplicarCorreccion("La construccion inicia", "La construcción inicia pronto")).toBeNull();
  });

  it("reconoce la eñe escrita como ni y nunca quita una tilde", () => {
    expect(mismaPalabra("disenios", "diseños")).toBe(true);
    expect(mismaPalabra("Disenos", "Diseños")).toBe(true);
    expect(mismaPalabra("está", "esta")).toBe(false);
    expect(mismaPalabra("convenio", "convento")).toBe(false);
  });
});

it("corrige sin modelo solo lo que tiene una forma posible", () => {
  expect(tildesSeguras("Areas y comparacion de disenios, esta mas cerca")).toBe("Áreas y comparación de diseños, esta mas cerca");
});

it("recorre los textos sin entrar en los campos omitidos", () => {
  expect(conTextos({ tipo: "a", filas: [["b", "c"]], n: 1, nada: null }, (t) => t.toUpperCase(), new Set(["tipo"]))).toEqual({ tipo: "a", filas: [["B", "C"]], n: 1, nada: null });
});
