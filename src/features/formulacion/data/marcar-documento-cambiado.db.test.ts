import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones, type EstadoFormulacion } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { crearFormulacion } from "./crear-formulacion";
import { marcarDocumentoCambiado } from "./marcar-documento-cambiado";

async function preparar(estado: EstadoFormulacion) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "en_formulacion" });
  const { id } = (await crearFormulacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null }))!;
  await db.update(formulaciones).set({ estado, edicionesDocumento: 2, errorPdf: "No compiló" }).where(eq(formulaciones.id, id));
  return id;
}

const fila = async (id: string) => (await db.select().from(formulaciones).where(eq(formulaciones.id, id)))[0];

describe("marcarDocumentoCambiado contra Postgres", () => {
  it("sube la edición y borra el error si sigue en revisión y en la edición leída", async () => {
    const id = await preparar("esperando_revision");
    expect(await marcarDocumentoCambiado({ formulacionId: id, edicion: 2 })).toBe(true);
    expect(await fila(id)).toMatchObject({ edicionesDocumento: 3, errorPdf: null });
  });

  it("no marca si otro cambio ya subió la edición ni si la formulación ya no espera revisión", async () => {
    const id = await preparar("esperando_revision");
    expect(await marcarDocumentoCambiado({ formulacionId: id, edicion: 1 })).toBe(false);
    const aprobada = await preparar("aprobada");
    expect(await marcarDocumentoCambiado({ formulacionId: aprobada, edicion: 2 })).toBe(false);
    expect((await fila(id)).edicionesDocumento).toBe(2);
    expect((await fila(aprobada)).edicionesDocumento).toBe(2);
  });
});
