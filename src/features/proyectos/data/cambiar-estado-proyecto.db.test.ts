import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { cambiarEstadoProyecto } from "./cambiar-estado-proyecto";

describe("cambiarEstadoProyecto contra Postgres", () => {
  it("cambia el estado si sigue en el de origen", async () => {
    const proyecto = await crearProyecto();

    expect(await cambiarEstadoProyecto(proyecto.id, "expediente", "en_evaluacion")).toEqual({ id: proyecto.id });

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado.estado).toBe("en_evaluacion");
  });

  it("no pisa un estado que otro movió entretanto", async () => {
    const proyecto = await crearProyecto({ estado: "en_revision" });

    expect(await cambiarEstadoProyecto(proyecto.id, "expediente", "listo")).toBeNull();

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado.estado).toBe("en_revision");
  });

  it("de dos cambios simultáneos desde el mismo origen gana uno solo", async () => {
    const proyecto = await crearProyecto();

    const resultados = await Promise.all([
      cambiarEstadoProyecto(proyecto.id, "expediente", "en_evaluacion"),
      cambiarEstadoProyecto(proyecto.id, "expediente", "rechazado"),
    ]);

    expect(resultados.filter(Boolean)).toHaveLength(1);
    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(["en_evaluacion", "rechazado"]).toContain(guardado.estado);
  });

  it("guarda la fecha de radicación cuando se la pasan y la deja si no", async () => {
    const proyecto = await crearProyecto({ estado: "listo" });
    const radicado = new Date("2026-12-04T15:00:00Z");

    await cambiarEstadoProyecto(proyecto.id, "listo", "radicado", radicado);
    await cambiarEstadoProyecto(proyecto.id, "radicado", "aprobado");

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado.radicadoEn).toEqual(radicado);
  });
});
