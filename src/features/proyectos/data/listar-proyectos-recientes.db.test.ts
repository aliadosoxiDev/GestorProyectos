import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { listarProyectosRecientes } from "./listar-proyectos-recientes";

describe("listarProyectosRecientes contra Postgres", () => {
  it("trae primero el último que se movió y respeta el límite", async () => {
    const [viejo, nuevo] = [await crearProyecto({ nombreCorto: "Viejo" }), await crearProyecto({ nombreCorto: "Nuevo" })];
    // Fechas futuras: otros tests pueden haber dejado proyectos en la misma base.
    await db.update(proyectos).set({ updatedAt: new Date("2100-01-01") }).where(eq(proyectos.id, viejo.id));
    await db.update(proyectos).set({ updatedAt: new Date("2100-01-02") }).where(eq(proyectos.id, nuevo.id));

    expect((await listarProyectosRecientes(2)).map((p) => p.nombreCorto)).toEqual(["Nuevo", "Viejo"]);
    expect(await listarProyectosRecientes(1)).toHaveLength(1);
  });
});
