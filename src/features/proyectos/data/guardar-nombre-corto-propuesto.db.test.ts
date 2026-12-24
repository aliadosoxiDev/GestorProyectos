import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { guardarNombreCortoPropuesto } from "./guardar-nombre-corto-propuesto";
import { proyectosSinNombreCorto } from "./proyectos-sin-nombre-corto";

const leer = async (id: string) => (await db.select().from(proyectos).where(eq(proyectos.id, id)))[0];

describe("nombre corto propuesto contra Postgres", () => {
  it("lo guarda sin cambiar la fecha de actividad y el proyecto deja de estar pendiente", async () => {
    const { id } = await crearProyecto({ nombre: "Dotación de conectividad para colegios" });
    const antes = await leer(id);
    expect((await proyectosSinNombreCorto(1000)).map((p) => p.id)).toContain(id);

    expect(await guardarNombreCortoPropuesto(id, antes.nombre, "Conectividad escolar")).toBe(true);

    const despues = await leer(id);
    expect(despues.nombreCorto).toBe("Conectividad escolar");
    expect(despues.updatedAt).toEqual(antes.updatedAt);
    expect((await proyectosSinNombreCorto(1000)).map((p) => p.id)).not.toContain(id);
  });

  it("no pisa el que escribió el equipo ni guarda uno de un nombre que ya cambió", async () => {
    const escrito = await crearProyecto({ nombre: "Nombre oficial", nombreCorto: "Del equipo" });
    expect(await guardarNombreCortoPropuesto(escrito.id, "Nombre oficial", "De Hugo")).toBe(false);
    expect((await leer(escrito.id)).nombreCorto).toBe("Del equipo");

    const renombrado = await crearProyecto({ nombre: "Nombre nuevo" });
    expect(await guardarNombreCortoPropuesto(renombrado.id, "Nombre viejo", "De Hugo")).toBe(false);
  });
});
