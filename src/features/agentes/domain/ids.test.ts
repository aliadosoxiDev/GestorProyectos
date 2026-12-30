import { describe, expect, it } from "vitest";
import { conIdsCompletos, conIdsCortos, idCompleto, idCorto, idsDe, sinCorchetes } from "./ids";

describe("sinCorchetes", () => {
  it("quita los corchetes de los ids y deja los textos como están", () => {
    expect(sinCorchetes([{ op: "cambiarObjetivo", id: "[o-1]", causaIds: ["[c1]", "c2"], texto: "Dotar [las aulas]", codigo: null, n: 3 }])).toEqual([
      { op: "cambiarObjetivo", id: "o-1", causaIds: ["c1", "c2"], texto: "Dotar [las aulas]", codigo: null, n: 3 },
    ]);
  });
});

describe("ids cortos", () => {
  const A = "a5c5689d-27eb-4a87-afc3-1c4f0a2174fb";
  const B = "d701c796-dbf6-4d20-8100-c432c8b379eb";
  const C = "d701ffff-dbf6-4d20-8100-c432c8b379eb";
  const ids = new Set([A, B, C, "operacion-1"]);

  it("van del id corto al verdadero, y se alargan si dos empiezan igual", () => {
    expect([A, B, C].map((id) => idCorto(id, ids))).toEqual(["a5c5", "d701c", "d701f"]);
    for (const id of ids) expect(idCompleto(idCorto(id, ids), ids)).toBe(id);
  });

  it("no cambian al quitar otro elemento", () => {
    expect(idCorto(A, new Set([A]))).toBe(idCorto(A, ids));
  });

  it("deja como vino el que no existe, el ambiguo y el muy corto", () => {
    for (const malo of ["ffff", "d701", "a5c"]) expect(idCompleto(malo, ids)).toBe(malo);
  });

  it("solo acorta los ids del modelo", () => {
    expect(conIdsCortos(`- [${A}] Aulas. Atiende: [${B}]. [alta] revisar`, ids)).toBe("- [a5c5] Aulas. Atiende: [d701c]. [alta] revisar");
  });

  it("solo completa los campos que llevan ids", () => {
    expect(conIdsCompletos([{ op: "cambiarProducto", id: "a5c5", sitioIds: ["d701c", "zzzz"], nombre: "a5c5", componenteId: "a5c5" }], ids)).toEqual([
      { op: "cambiarProducto", id: A, sitioIds: [B, "zzzz"], nombre: "a5c5", componenteId: "a5c5" },
    ]);
  });

  it("junta los ids de todos los niveles", () => {
    expect(idsDe({ productos: [{ id: "p", indicadores: [{ id: "i", meta: { valor: 1 } }] }] })).toEqual(new Set(["p", "i"]));
  });
});
