import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { adjuntosChat, documentos, evaluaciones, proyectos } from "@/db/schema";
import { crearEvaluacion, crearProyecto } from "@test/db/fixtures";
import { crearDocumento } from "@/features/expediente/data/crear-documento";
import { crearVersionDocumento } from "@/features/expediente/data/crear-version-documento";
import { eliminarProyecto } from "./eliminar-proyecto";

describe("eliminarProyecto contra Postgres", () => {
  it("borra el proyecto con su expediente y devuelve las rutas de los archivos", async () => {
    const proyecto = await crearProyecto();
    const { id: documentoId } = await crearDocumento({
      proyectoId: proyecto.id,
      nombre: "acta.pdf",
      storagePath: `${proyecto.id}/acta.pdf`,
      mimeType: "application/pdf",
      tamanoBytes: 10,
      subidoPor: null,
    });
    await crearVersionDocumento({
      proyectoId: proyecto.id,
      documentoId,
      origen: "manual",
      storagePath: `${proyecto.id}/acta-2.pdf`,
      mimeType: "application/pdf",
      tamanoBytes: 12,
      sha256: null,
      creadaPor: null,
    });
    await crearEvaluacion(proyecto.id);
    await db.insert(adjuntosChat).values({ proyectoId: proyecto.id, nombre: "foto.png", storagePath: `${proyecto.id}/chat/foto.png`, mimeType: "image/png", tamanoBytes: 5 });

    expect((await eliminarProyecto(proyecto.id))?.sort()).toEqual([`${proyecto.id}/acta-2.pdf`, `${proyecto.id}/acta.pdf`, `${proyecto.id}/chat/foto.png`]);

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
