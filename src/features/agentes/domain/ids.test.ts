import { describe, expect, it } from "vitest";
import { sinCorchetes } from "./ids";

describe("sinCorchetes", () => {
  it("quita los corchetes de los ids y deja los textos como están", () => {
    expect(sinCorchetes([{ op: "cambiarObjetivo", id: "[o-1]", causaIds: ["[c1]", "c2"], texto: "Dotar [las aulas]", codigo: null, n: 3 }])).toEqual([
      { op: "cambiarObjetivo", id: "o-1", causaIds: ["c1", "c2"], texto: "Dotar [las aulas]", codigo: null, n: 3 },
    ]);
  });
});
