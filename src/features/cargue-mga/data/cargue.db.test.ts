import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { modelosMga, proyectos } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { modeloCoherente } from "@test/fixtures/modelo-mga";
import { listarProyectosCargue } from "./listar-proyectos-cargue";
import { obtenerInsumosCargue } from "./obtener-insumos-cargue";

describe("datos del cargue contra Postgres", () => {
  it("un proyecto recién creado sale en la lista y no trae modelo ni presupuesto", async () => {
    const { id } = await crearProyecto({ nombreCorto: "Cargue", departamento: "Risaralda", municipios: ["Apía"] });
    await db.update(proyectos).set({ idMga: "1836577" }).where(eq(proyectos.id, id));
    expect((await listarProyectosCargue()).find((p) => p.id === id)).toMatchObject({ nombreCorto: "Cargue", idMga: "1836577" });
    expect(await obtenerInsumosCargue(id)).toMatchObject({ proyecto: { id, departamento: "Risaralda", municipios: ["Apía"], otrosTerritorios: [] }, modelo: null, presupuesto: null });
  });

  it("trae el modelo con su versión", async () => {
    const { id } = await crearProyecto({});
    const modelo = modeloCoherente();
    await db.insert(modelosMga).values({ proyectoId: id, modelo, version: 4, fuentes: {} as never });
    expect((await obtenerInsumosCargue(id))?.modelo).toEqual({ modelo, version: 4 });
  });

  it("un proyecto que no existe es null", async () => {
    expect(await obtenerInsumosCargue("00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});
