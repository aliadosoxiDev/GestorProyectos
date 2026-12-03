import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { cambiarColorProyecto } from "./cambiar-color-proyecto";

describe("cambiarColorProyecto contra Postgres", () => {
  it("guarda el color sin mover la fecha de actividad", async () => {
    const proyecto = await crearProyecto();
    const [antes] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));

    expect(await cambiarColorProyecto(proyecto.id, "violeta")).toBe(true);

    const [despues] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(despues.color).toBe("violeta");
    expect(despues.updatedAt).toEqual(antes.updatedAt);
  });

  it("devuelve false si el proyecto no existe", async () => {
    expect(await cambiarColorProyecto(crypto.randomUUID(), "rosa")).toBe(false);
  });
});
