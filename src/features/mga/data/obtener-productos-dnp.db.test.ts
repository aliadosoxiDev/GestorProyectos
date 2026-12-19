import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { catalogoIndicadoresDnp, catalogoProductosDnp } from "@/db/schema";
import { obtenerProductosDnp } from "./obtener-productos-dnp";

const producto = (codigo: string, vigente = true) => ({
  codigo,
  sector: "22",
  sectorNombre: "Educación",
  programa: codigo.slice(0, 4),
  programaNombre: "Programa de prueba",
  nombre: `Producto ${codigo}`,
  descripcion: "",
  medidoA: "Número de sedes",
  nacional: false,
  territorial: true,
  tipologias: ["A"],
  version: "2025-04-14",
  vigente,
});

describe("obtenerProductosDnp contra Postgres", () => {
  it("sin códigos no consulta", async () => {
    expect(await obtenerProductosDnp([])).toEqual(new Map());
  });

  it("trae los productos pedidos con sus indicadores, vigentes o no, y omite los que no existen", async () => {
    await db.insert(catalogoProductosDnp).values([producto("9901001"), producto("9901002", false)]).onConflictDoNothing();
    await db
      .insert(catalogoIndicadoresDnp)
      .values([
        { codigo: "990100101", productoCodigo: "9901001", nombre: "Secundario", unidad: "Número", principal: false, version: "2025-04-14" },
        { codigo: "990100100", productoCodigo: "9901001", nombre: "Principal", unidad: "Número", principal: true, version: "2025-04-14" },
      ])
      .onConflictDoNothing();

    const mapa = await obtenerProductosDnp(["9901001", "9901002", "9901999"]);
    expect([...mapa.keys()].sort()).toEqual(["9901001", "9901002"]);
    expect(mapa.get("9901001")).toEqual({
      codigo: "9901001",
      nombre: "Producto 9901001",
      vigente: true,
      indicadores: [
        { codigo: "990100100", nombre: "Principal", principal: true },
        { codigo: "990100101", nombre: "Secundario", principal: false },
      ],
    });
    expect(mapa.get("9901002")).toMatchObject({ vigente: false, indicadores: [] });
  });
});
