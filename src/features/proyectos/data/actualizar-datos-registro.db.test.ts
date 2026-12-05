import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { proyectos } from "@/db/schema";
import { crearProyecto } from "@test/db/fixtures";
import { actualizarDatosRegistro } from "./actualizar-datos-registro";

describe("actualizarDatosRegistro contra Postgres", () => {
  it("corrige nombre, BPIN, contribuyente y radicación aunque el proyecto ya no esté en borrador", async () => {
    const proyecto = await crearProyecto({ estado: "radicado" });
    const radicadoEn = new Date("2026-12-01T17:00:00Z");

    const r = await actualizarDatosRegistro(proyecto.id, { nombre: "Nombre de la MGA", bpin: "2025000040013", contribuyente: "Empresa S.A.", radicadoEn });

    expect(r).toEqual({ id: proyecto.id });
    const [guardado] = await db.select().from(proyectos).where(eq(proyectos.id, proyecto.id));
    expect(guardado).toMatchObject({ nombre: "Nombre de la MGA", bpin: "2025000040013", contribuyente: "Empresa S.A.", radicadoEn, estado: "radicado" });
  });

  it("devuelve null si el proyecto no existe", async () => {
    expect(await actualizarDatosRegistro("00000000-0000-4000-8000-000000000000", { nombre: "X Y Z" })).toBeNull();
  });
});
