import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { cambiarTipologia } from "./cambiar-tipologia";

describe("cambiarTipologia contra Postgres", () => {
  it("guarda una tipología de la línea del proyecto en cualquier estado", async () => {
    const proyecto = await crearProyecto({ lineaInversion: "educacion", estado: "en_revision" });

    expect(await cambiarTipologia(proyecto.id, "educacion_computo_tic")).toBe(true);

    const [despues] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(despues.tipologia).toBe("educacion_computo_tic");
  });

  it("no guarda una tipología de otra línea", async () => {
    const proyecto = await crearProyecto({ lineaInversion: "salud" });

    expect(await cambiarTipologia(proyecto.id, "educacion_computo_tic")).toBe(false);

    const [despues] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(despues.tipologia).toBeNull();
  });

  it("devuelve false si el proyecto no existe", async () => {
    expect(await cambiarTipologia(crypto.randomUUID(), "educacion_computo_tic")).toBe(false);
  });
});
