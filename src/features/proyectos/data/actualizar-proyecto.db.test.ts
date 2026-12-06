import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { crearEvaluacion, crearProyecto } from "@test/db/fixtures";
import { actualizarProyecto } from "./actualizar-proyecto";

const cambios = (estado: "ideacion" | "expediente" | "en_formulacion") => ({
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

describe("actualizarProyecto contra Postgres", () => {
  it("corrige un proyecto recién creado y le cambia la etapa de inicio", async () => {
    const proyecto = await crearProyecto({ estado: "ideacion" });

    expect(await actualizarProyecto(proyecto.id, cambios("en_formulacion"))).toEqual({ id: proyecto.id });

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado).toMatchObject({ estado: "en_formulacion", origen: "externo", formuladoPor: "Secretaría de Planeación" });
  });

  it("no toca un proyecto que ya pasó por el agente evaluador", async () => {
    const proyecto = await crearProyecto({ estado: "expediente" });
    await crearEvaluacion(proyecto.id);

    expect(await actualizarProyecto(proyecto.id, cambios("en_formulacion"))).toBeNull();

    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado.estado).toBe("expediente");
  });

  it("no toca un proyecto fuera de las etapas de inicio", async () => {
    const proyecto = await crearProyecto({ estado: "listo" });
    expect(await actualizarProyecto(proyecto.id, cambios("ideacion"))).toBeNull();
  });
});
