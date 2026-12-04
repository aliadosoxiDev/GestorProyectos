import { describe, expect, it } from "vitest";
import { moverEnLista } from "./orden";

const lista = [
  { id: "a", activo: true },
  { id: "x", activo: false },
  { id: "b", activo: true },
  { id: "c", activo: true },
];
const ids = (l: { id: string }[]) => l.map((f) => f.id);

describe("moverEnLista", () => {
  it("intercambia con el vecino de su mismo estado y salta los del otro", () => {
    expect(ids(moverEnLista(lista, "b", "subir"))).toEqual(["b", "x", "a", "c"]);
    expect(ids(moverEnLista(lista, "b", "bajar"))).toEqual(["a", "x", "c", "b"]);
  });

  it("no mueve el primero hacia arriba ni el último hacia abajo", () => {
    expect(ids(moverEnLista(lista, "a", "subir"))).toEqual(ids(lista));
    expect(ids(moverEnLista(lista, "c", "bajar"))).toEqual(ids(lista));
    expect(ids(moverEnLista(lista, "x", "bajar"))).toEqual(ids(lista));
  });

  it("ignora un id que no está", () => {
    expect(moverEnLista(lista, "z", "subir")).toBe(lista);
  });
});
