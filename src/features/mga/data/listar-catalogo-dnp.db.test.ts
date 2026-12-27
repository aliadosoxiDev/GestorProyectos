import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { catalogoIndicadoresDnp, catalogoProductosDnp } from "@/db/schema";
import { listarCatalogoDnp } from "./listar-catalogo-dnp";

const producto = (codigo: string, vigente: boolean) => ({
  codigo,
  sector: "99",
  sectorNombre: "Sector de prueba",
  programa: codigo.slice(0, 4),
  programaNombre: "Programa de prueba",
  nombre: `Producto ${codigo}`,
  descripcion: "Descripción",
  medidoA: "Número",
  nacional: false,
  territorial: true,
  tipologias: ["A"],
  version: "2025-04-14",
  vigente,
});

describe("listarCatalogoDnp contra Postgres", () => {
  it("trae solo lo vigente, cada producto con sus indicadores", async () => {
    await db.insert(catalogoProductosDnp).values([producto("9902001", true), producto("9902002", false)]).onConflictDoNothing();
    await db
      .insert(catalogoIndicadoresDnp)
      .values({ codigo: "990200100", productoCodigo: "9902001", nombre: "Principal", unidad: "Número", principal: true, version: "2025-04-14" })
      .onConflictDoNothing();

    const propios = (await listarCatalogoDnp()).filter((p) => p.codigo.startsWith("9902"));
    expect(propios).toEqual([
      {
        codigo: "9902001",
        nombre: "Producto 9902001",
        descripcion: "Descripción",
        programa: "Programa de prueba",
        medidoA: "Número",
        sector: "Sector de prueba",
        territorial: true,
        indicadores: [{ codigo: "990200100", nombre: "Principal", principal: true }],
      },
    ]);
  });
});
