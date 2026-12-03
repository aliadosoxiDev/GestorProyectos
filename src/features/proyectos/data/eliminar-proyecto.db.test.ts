import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { documentos, evaluaciones, proyectos } from "@/db/schema";
import { crearEvaluacion, crearProyecto } from "@test/db/fixtures";
import { eliminarProyecto } from "./eliminar-proyecto";

describe("eliminarProyecto contra Postgres", () => {
  it("borra el proyecto con su expediente y devuelve las rutas de los archivos", async () => {
    const proyecto = await crearProyecto();
    await db.insert(documentos).values({
      proyectoId: proyecto.id,
      nombre: "acta.pdf",
      storagePath: `${proyecto.id}/acta.pdf`,
      mimeType: "application/pdf",
      tamanoBytes: 10,
    });
    await crearEvaluacion(proyecto.id);

    expect(await eliminarProyecto(proyecto.id)).toEqual([`${proyecto.id}/acta.pdf`]);

    expect(await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id))).toHaveLength(0);
    expect(await db.select().from(documentos).where(eq(documentos.proyectoId, proyecto.id))).toHaveLength(0);
    expect(await db.select().from(evaluaciones).where(eq(evaluaciones.proyectoId, proyecto.id))).toHaveLength(0);
  });

  it("no borra un proyecto que la IA está evaluando", async () => {
    const proyecto = await crearProyecto({ estado: "en_evaluacion" });

    expect(await eliminarProyecto(proyecto.id)).toBeNull();
    expect(await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id))).toHaveLength(1);
  });
});
