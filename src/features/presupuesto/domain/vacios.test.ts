import { describe, expect, it } from "vitest";
import { partida, presupuestoCompleto } from "@test/fixtures/presupuesto";
import { cifrasDe, vaciosDe } from "./vacios";

describe("cifrasDe", () => {
  it("trae todas las cifras con su valor y su fuente, y los vacíos son las que no tienen valor", () => {
    const presupuesto = {
      ...presupuestoCompleto,
      componentes: [{ id: "c1", nombre: "Dotación", partidas: [partida({ id: "p1", concepto: "Portátil", valorUnitario: null })] }],
    };
    const cifras = cifrasDe(presupuesto);
    const precio = cifras.find((c) => c.clave === "precio:p1");
    expect(precio).toMatchObject({ etiqueta: "precio de Portátil, en Dotación", valor: null, destino: { campo: "partida_precio", partidaId: "p1" } });
    expect(cifras.find((c) => c.clave === "cantidad:p1")?.valor).not.toBeNull();
    expect(vaciosDe(presupuesto).map((v) => v.clave)).toEqual(cifras.filter((c) => c.valor === null).map((c) => c.clave));
    expect(cifras.some((c) => c.clave === "utilidad:gerencia")).toBe(false);
  });
});
