import { describe, expect, it } from "vitest";
import { abrirFilas, combinarFilas, componerResumen, esSeparador, filaNueva, presentarLinea, type Fila } from "./borrador-memoria";

const BASE = "**Alcance**\n[formulacion · 29 dic] Son 137 sedes\n\n**Pendientes**\n- Confirmar acceso\n- Pedir códigos";
const editar = (filas: Fila[], original: string, cambio: Partial<Fila>) => filas.map((f) => (f.original === original ? { ...f, ...cambio } : f));

describe("componerResumen", () => {
  it("deja idéntico lo que nadie tocó", () => {
    const raro = "\nA  \n\n\n\n  B\n";
    expect(componerResumen(abrirFilas(raro))).toBe(raro);
    expect(componerResumen(abrirFilas(""))).toBe("");
  });

  it("corrige, borra y agrega sin tocar las demás líneas", () => {
    const filas = [...editar(editar(abrirFilas(BASE), "- Confirmar acceso", { quitada: true }), "- Pedir códigos", { texto: "- Códigos listos" }), filaNueva("Usar COP"), filaNueva("  ")];
    expect(componerResumen(filas)).toBe(BASE.replace("- Confirmar acceso\n- Pedir códigos", "- Códigos listos\nUsar COP"));
  });

  it("borra una línea que quedó vacía, pero no los separadores", () => {
    expect(componerResumen(editar(abrirFilas("A\n\nB"), "B", { texto: " " }))).toBe("A");
    expect(abrirFilas("A\n\nB").map(esSeparador)).toEqual([false, true, false]);
  });
});

it("quita las marcas de markdown solo al mostrar", () => {
  expect(presentarLinea("**Pendientes**:")).toEqual({ titulo: true, texto: "Pendientes" });
  expect(presentarLinea("## Alcance")).toEqual({ titulo: true, texto: "Alcance" });
  expect(presentarLinea("- Confirmar acceso")).toEqual({ titulo: false, texto: "Confirmar acceso" });
  expect(presentarLinea("[formulacion · 29 dic] Son 137")).toEqual({ titulo: false, texto: "[formulacion · 29 dic] Son 137" });
});

describe("combinarFilas", () => {
  it("conserva los cambios de la persona y lo que llegó entretanto", () => {
    const filas = [...editar(editar(abrirFilas(BASE), "- Confirmar acceso", { quitada: true }), "- Pedir códigos", { texto: "- Códigos listos" }), filaNueva("Usar COP")];
    const combinada = combinarFilas(BASE, filas, `${BASE}\n- Llamar a la alcaldía`);
    expect(componerResumen(combinada)).toBe(BASE.replace("- Confirmar acceso\n- Pedir códigos", "- Códigos listos\n- Llamar a la alcaldía\nUsar COP"));
    expect(combinada.filter((f) => f.marca).map((f) => [f.texto, f.marca])).toEqual([["- Llamar a la alcaldía", "nueva"]]);
  });

  it("si la misma línea cambió, deja las dos versiones a la vista", () => {
    const filas = editar(abrirFilas("A\nB"), "B", { texto: "B mía" });
    expect(combinarFilas("A\nB", filas, "A\nB de Hugo").map((f) => [f.texto, f.marca])).toEqual([["A", undefined], ["B de Hugo", "nueva"], ["B mía", "tuya"]]);
  });

  it("pone la versión de la persona junto a la que llegó, no al final", () => {
    const filas = editar(abrirFilas(BASE), "[formulacion · 29 dic] Son 137 sedes", { texto: "Son 140 sedes" });
    const reciente = BASE.replace("137", "138");
    expect(componerResumen(combinarFilas(BASE, filas, reciente))).toBe(reciente.replace("138 sedes", "138 sedes\nSon 140 sedes"));
  });

  it("no adivina entre líneas repetidas ni duplica lo que ya está", () => {
    const filas = editar(abrirFilas("A\nB"), "B", { quitada: true });
    expect(componerResumen(combinarFilas("A\nB", filas, "A\nB\nB"))).toBe("A\nB\nB");
    expect(componerResumen(combinarFilas("A", [...abrirFilas("A"), filaNueva("C")], "A\nC"))).toBe("A\nC");
  });

  it("aguanta un segundo choque sin perder la versión de la persona", () => {
    const una = combinarFilas("A\nB", editar(abrirFilas("A\nB"), "B", { texto: "B mía" }), "A\nB2");
    expect(componerResumen(combinarFilas("A\nB2", una, "A\nB3"))).toBe("A\nB3\nB mía");
  });

  it("no da por repetida una corrección igual a una línea que también cambió", () => {
    const filas = editar(editar(abrirFilas("A\nB"), "A", { texto: "B" }), "B", { texto: "C" });
    expect(componerResumen(combinarFilas("A\nB", filas, "D\nB"))).toBe("D\nB\nC");
  });

  it("no borra el mismo texto si apareció en otra sección", () => {
    const base = "## Presupuesto\nPendiente\nIVA\n## Contratación\nPliego";
    const reciente = "## Presupuesto\nIVA\n## Contratación\nPliego\nPendiente";
    const combinada = combinarFilas(base, editar(abrirFilas(base), "Pendiente", { quitada: true }), reciente);
    expect(componerResumen(combinada)).toBe(reciente);
    expect(combinada.at(-1)?.marca).toBe("nueva");
  });

  it("una línea vaciada llega como borrada y conserva su texto para deshacer", () => {
    const combinada = combinarFilas("A\nB", editar(abrirFilas("A\nB"), "B", { texto: "" }), "A\nB\nC");
    expect(combinada[1]).toMatchObject({ texto: "B", quitada: true });
  });
});
