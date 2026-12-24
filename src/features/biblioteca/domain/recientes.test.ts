import { expect, it } from "vitest";
import { archivosRecientes } from "./recientes";

const archivo = (id: string, fecha: string | null, estado: string | null = "texto") => ({ id, fecha, subido: { estado } });

it("ordena por fecha, deja primero los que Hugo está ubicando y al final los que no tienen fecha", () => {
  const archivos = [
    archivo("sin-fecha", null),
    archivo("viejo", "2026-12-01T00:00:00.000Z"),
    archivo("ubicando", "2026-11-01T00:00:00.000Z", null),
    archivo("nuevo", "2026-12-20T00:00:00.000Z"),
  ];
  expect(archivosRecientes(archivos, 4).map((a) => a.id)).toEqual(["ubicando", "nuevo", "viejo", "sin-fecha"]);
  expect(archivosRecientes(archivos, 2)).toHaveLength(2);
});
