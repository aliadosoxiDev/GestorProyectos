import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { buscarProyectosPorReferencia } from "./buscar-proyectos-por-referencia";

async function crear(nombre: string, bpin: string | null = null) {
  const [p] = await db.insert(proyectos).values({ nombre, entidad: "Gobernación de Risaralda", bpin }).returning({ id: proyectos.id });
  return p.id;
}

describe("buscarProyectosPorReferencia contra Postgres", () => {
  it("encuentra por BPIN exacto", async () => {
    const id = await crear("Dotación escolar Apía", "2025000040013");
    expect((await buscarProyectosPorReferencia(" 2025000040013 ")).map((p) => p.id)).toEqual([id]);
  });

  it("prefiere el nombre exacto sin distinguir mayúsculas", async () => {
    const id = await crear("Puente El Retiro");
    await crear("Puente El Retiro fase 2");
    expect((await buscarProyectosPorReferencia("puente el retiro")).map((p) => p.id)).toEqual([id]);
  });

  it("si no hay exacto, devuelve los que contienen la referencia", async () => {
    await crear("Vía Quinchía tramo 1");
    await crear("Vía Quinchía tramo 2");
    expect(await buscarProyectosPorReferencia("quinchía")).toHaveLength(2);
  });

  it("trata % y _ como texto", async () => {
    await crear("Colegio 100% digital");
    expect(await buscarProyectosPorReferencia("%")).toHaveLength(1);
    expect(await buscarProyectosPorReferencia("_")).toHaveLength(0);
  });
});
