import { describe, expect, it } from "vitest";
import type { EdicionFase } from "@/db/schema";
import { textosDeClaude, tocaLoDeClaude } from "./autoria";

const edicion = (deClaude: boolean, antes: string | null, despues: string | null) => ({
  deClaude, edicion: [{ tipo: "capitulo", formulacionId: "f", capitulo: "problema", antes: null, despues: null, fragmentos: [{ antes, despues }] } as unknown as EdicionFase],
});
const toca = (pieza: string, frase: string, ...ediciones: ReturnType<typeof edicion>[]) => tocaLoDeClaude(pieza, frase, textosDeClaude(ediciones, "f", (t) => t));

describe("tocaLoDeClaude", () => {
  const hugo = "La escuela abre los martes.";
  const junto = `${hugo} Se cerraron las instalaciones.`;
  it("rechaza la frase de Claude aunque empiece en una palabra de Hugo, y deja la de Hugo", () => {
    const e = edicion(true, hugo, junto);
    expect(toca(junto, "Se cerraron las instalaciones.", e)).toBe(true);
    expect(toca(junto, "martes. Se cerraron las instalaciones.", e)).toBe(true);
    expect(toca(junto, "La escuela abre los martes.", e)).toBe(false);
  });
  it("cambiar una palabra no le atribuye el párrafo", () => {
    const e = edicion(true, "Son 12 sedes rurales, todas con daño en la cubierta.", "Son 14 sedes rurales, todas con daño en la cubierta.");
    const pieza = "Son 14 sedes rurales, todas con daño en la cubierta.";
    expect(toca(pieza, "todas con daño en la cubierta", e)).toBe(false);
    expect(toca(pieza, "Son 14 sedes rurales", e)).toBe(true);
  });
  it("sigue lo que escribió Claude después de que Hugo cambia el mismo párrafo", () => {
    const final = "La escuela abre los lunes. Se cerraron las instalaciones.";
    const ediciones = [edicion(true, hugo, junto), edicion(false, junto, final)];
    expect(toca(final, "La escuela abre los lunes", ...ediciones)).toBe(false);
    expect(toca(final, "Se cerraron las instalaciones", ...ediciones)).toBe(true);
  });
  it("una frase igual que Hugo escribió en otra parte sí se puede revisar", () => {
    expect(toca("No hay agua potable. Otro capítulo. No hay agua potable.", "No hay agua potable.", edicion(true, null, "Algo que no está"))).toBe(false);
    const e = edicion(true, null, "En la vereda no hay agua potable.");
    expect(toca("En la vereda no hay agua potable. La sede urbana no hay agua potable.", "no hay agua potable.", e)).toBe(false);
  });
});
