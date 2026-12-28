import { describe, expect, it } from "vitest";
import { crearUsuario } from "@test/db/fixtures";
import { marcarVistas } from "./marcar-vistas";
import { obtenerUltimaVista } from "./obtener-ultima-vista";

describe("novedades vistas contra Postgres", () => {
  it("guarda por persona hasta dónde vio y nunca retrocede", async () => {
    const [sara, paula] = [await crearUsuario(), await crearUsuario()];
    expect(await obtenerUltimaVista(sara)).toBeNull();

    await marcarVistas(sara, 2);
    await marcarVistas(sara, 5);
    await marcarVistas(sara, 3);

    expect(await obtenerUltimaVista(sara)).toBe(5);
    expect(await obtenerUltimaVista(paula)).toBeNull();
  });
});
