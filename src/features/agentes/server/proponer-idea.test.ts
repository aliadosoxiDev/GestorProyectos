import { beforeEach, describe, expect, it, vi } from "vitest";

const listar = vi.hoisted(() => vi.fn());
vi.mock("@/features/alcance/data/listar-cambios-alcance", () => ({ listarCambiosAlcance: listar }));

import { proponedorDeIdea } from "./proponer-idea";

const pedido = { indicaciones: "Son 175 sedes", cambios: [{ dato: "Sedes", antes: "176", despues: "175", fuente: null }] };

describe("proponedorDeIdea", () => {
  const anotar = vi.fn(() => ({ ok: true, aviso: "Queda como tarjeta" }));
  beforeEach(() => {
    anotar.mockClear();
    listar.mockResolvedValue([]);
  });

  it("deja la tarjeta de una vez si el pedido no cambia el alcance", async () => {
    await proponedorDeIdea("p1", { anotar })({ ...pedido, cambiaAlcance: false });
    expect(anotar).toHaveBeenCalledWith({ tipo: "idear", ...pedido });
  });

  it("pide proponer el alcance una sola vez y después avisa en la tarjeta que falta", async () => {
    const proponer = proponedorDeIdea("p1", { anotar });
    expect(await proponer({ ...pedido, cambiaAlcance: true })).toHaveProperty("error");
    expect(anotar).not.toHaveBeenCalled();
    await proponer({ ...pedido, cambiaAlcance: true });
    expect(anotar).toHaveBeenCalledWith({ tipo: "idear", ...pedido, alcance: "sin-proponer" });
  });

  it("con un cambio de alcance por confirmar, la tarjeta manda a confirmarlo antes", async () => {
    listar.mockResolvedValue([{ estado: "confirmado" }, { estado: "pendiente" }]);
    await proponedorDeIdea("p1", { anotar })({ ...pedido, cambiaAlcance: true });
    expect(anotar).toHaveBeenCalledWith({ tipo: "idear", ...pedido, alcance: "propuesto" });
  });
});
