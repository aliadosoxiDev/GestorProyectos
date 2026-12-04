import { describe, expect, it } from "vitest";
import { moverEnLista } from "./orden";

const lista = [
  { id: "a", activo: true, documento: "mga" },
  { id: "x", activo: false, documento: "mga" },
  { id: "b", activo: true, documento: "mga" },
  { id: "c", activo: true, documento: "mga" },
];
const ids = (l: { id: string }[]) => l.map((f) => f.id);

describe("moverEnLista", () => {
  it("intercambia con el vecino de su mismo estado y salta los del otro", () => {
    expect(ids(moverEnLista(lista, "b", "subir"))).toEqual(["b", "x", "a", "c"]);
    expect(ids(moverEnLista(lista, "b", "bajar"))).toEqual(["a", "x", "c", "b"]);
  });

  it("con los activos, solo intercambia dentro del mismo documento", () => {
    const mixta = [
      { id: "a", activo: true, documento: "mga" },
      { id: "r", activo: true, documento: "riesgos" },
      { id: "b", activo: true, documento: "mga" },
      { id: "x", activo: false, documento: "riesgos" },
      { id: "y", activo: false, documento: "mga" },
    ];
    expect(ids(moverEnLista(mixta, "b", "subir"))).toEqual(["b", "r", "a", "x", "y"]);
    expect(ids(moverEnLista(mixta, "r", "subir"))).toEqual(ids(mixta));
    // Los inactivos se muestran juntos sin importar el documento.
    expect(ids(moverEnLista(mixta, "y", "subir"))).toEqual(["a", "r", "b", "y", "x"]);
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
