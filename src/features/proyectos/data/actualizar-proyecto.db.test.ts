import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones, proyectos } from "@/db/schema";
import { crearEvaluacion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { actualizarProyecto } from "./actualizar-proyecto";

const cambios = (estado: "ideacion" | "expediente") => ({
  nombre: "Proyecto corregido",
  entidad: "Gobernación de Risaralda",
  contribuyente: null,
  departamento: null,
  municipios: [],
  descripcion: null,
  modalidad: "oxi_reconstruccion" as const,
  opcion: "fiducia" as const,
  fase: "factibilidad" as const,
  lineaInversion: "educacion" as const,
  tipoIntervencion: "dotacion" as const,
  tipologia: null,
  bpin: null,
  origen: "externo" as const,
  formuladoPor: "Secretaría de Planeación",
  estado,
});

/** Una idea del proyecto en el estado dado, como la deja la revisión del equipo. */
async function crearIdea(proyectoId: string, estado: "aprobada" | "esperando_revision") {
  await db.insert(ideaciones).values({ proyectoId, iniciadaPor: await crearUsuario(), estado });
}

describe("actualizarProyecto contra Postgres", () => {
  it("corrige un proyecto en ideación", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });

    expect(await actualizarProyecto(proyecto.id, cambios("ideacion"))).toEqual({ id: proyecto.id });

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado).toMatchObject({ estado: "ideacion", origen: "externo", formuladoPor: "Secretaría de Planeación" });
  });

  it("guarda un proyecto en ideación sin clasificación y lo pasa a estructuración con la idea aprobada", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    await crearIdea(proyecto.id, "aprobada");
    const sinClasificacion = { ...cambios("ideacion"), entidad: null, modalidad: null, opcion: null, fase: null, lineaInversion: null, tipoIntervencion: null };

    expect(await actualizarProyecto(proyecto.id, sinClasificacion)).toEqual({ id: proyecto.id });
    const [enIdeacion] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(enIdeacion).toMatchObject({ estado: "ideacion", modalidad: null, entidad: null });

    expect(await actualizarProyecto(proyecto.id, cambios("expediente"))).toEqual({ id: proyecto.id });
    const [estructurado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(estructurado).toMatchObject({ estado: "expediente", modalidad: "oxi_reconstruccion", entidad: "Gobernación de Risaralda" });
  });

  it("no pasa a estructuración un proyecto sin idea aprobada", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    await crearIdea(proyecto.id, "esperando_revision");

    expect(await actualizarProyecto(proyecto.id, cambios("expediente"))).toBeNull();

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado.estado).toBe("ideacion");
  });

  it("no toca un proyecto que ya pasó por el agente evaluador", async () => {
    const proyecto = await crearProyecto({ estado: "expediente" });
    await crearEvaluacion(proyecto.id);

    expect(await actualizarProyecto(proyecto.id, cambios("ideacion"))).toBeNull();

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado.estado).toBe("expediente");
  });

  it("no toca un proyecto fuera de las etapas del asistente", async () => {
    const proyecto = await crearProyecto({ estado: "listo" });
    expect(await actualizarProyecto(proyecto.id, cambios("ideacion"))).toBeNull();
  });

  it("guarda los demás departamentos con sus municipios y su entidad", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });
    const otrosTerritorios = [{ departamento: "Caldas", municipios: ["Palestina"], entidad: "Gobernación de Caldas" }];
    await actualizarProyecto(proyecto.id, { ...cambios("ideacion"), departamento: "Risaralda", otrosTerritorios });

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(proyecto.id).toBe(guardado.id);
    expect(guardado.otrosTerritorios).toEqual(otrosTerritorios);
  });
});
