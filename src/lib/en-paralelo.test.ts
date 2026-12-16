import { describe, expect, it } from "vitest";
import { enParalelo, enTandas } from "./en-paralelo";

describe("enParalelo", () => {
  it("respeta el límite y conserva el orden", async () => {
    let activos = 0;
    let maximo = 0;
    const resultado = await enParalelo([30, 10, 20, 5, 15], 2, async (ms, i) => {
      activos++;
      maximo = Math.max(maximo, activos);
      await new Promise((ok) => setTimeout(ok, ms));
      activos--;
      return i * 10;
    });
    expect(resultado).toEqual([0, 10, 20, 30, 40]);
    expect(maximo).toBe(2);
  });

  it("con una lista vacía no llama a la función", async () => {
    expect(await enParalelo([], 4, async () => 1)).toEqual([]);
  });
});

describe("enTandas", () => {
  it("parte la lista y deja el resto en la última tanda", () => {
    expect(enTandas([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(enTandas([], 3)).toEqual([]);
  });
});
