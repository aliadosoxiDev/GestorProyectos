import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { formulaciones, proyectos, type EstadoFormulacion, type EstadoProyecto } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { crearFormulacion } from "./crear-formulacion";
import { registrarRevisionFormulacion } from "./registrar-revision-formulacion";

async function preparar(estado: EstadoFormulacion, estadoProyecto: EstadoProyecto = "en_formulacion") {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: estadoProyecto });
  const formulacion = (await crearFormulacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null }))!;
  await db.update(formulaciones).set({ estado, validacion: { pasa: true, resumen: "Bien", observaciones: [] } }).where(eq(formulaciones.id, formulacion.id));
  return { usuario, proyectoId: proyecto.id, formulacionId: formulacion.id };
}

const estadoDe = async (proyectoId: string) =>
  (await db.select({ estado: proyectos.estado }).from(proyectos).where(eq(proyectos.id, proyectoId)))[0].estado;

describe("registrarRevisionFormulacion contra Postgres", () => {
  it("aprobar el documento no mueve el proyecto: declararlo listo es otro paso", async () => {
    const { usuario, proyectoId, formulacionId } = await preparar("esperando_revision");

    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: true, edicionRevisada: 0, comentario: "Bien", revisorId: usuario })).toBe(true);

    const [fila] = await db.select().from(formulaciones).where(eq(formulaciones.id, formulacionId));
    expect(fila).toMatchObject({ estado: "aprobada", revisadaPor: usuario, comentarioRevision: "Bien" });
    expect(await estadoDe(proyectoId)).toBe("en_formulacion");
  });

  it("no aprueba con el dictamen desfavorable, pero sí deja pedir ajustes", async () => {
    const { usuario, formulacionId } = await preparar("esperando_revision");
    await db.update(formulaciones).set({ validacion: { pasa: false, resumen: "Faltan indicadores", observaciones: [] } }).where(eq(formulaciones.id, formulacionId));

    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: true, edicionRevisada: 0, comentario: null, revisorId: usuario })).toBe(false);
    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: false, comentario: "Ajusta", revisorId: usuario })).toBe(true);
  });

  it("pedir ajustes no mueve el proyecto", async () => {
    const { usuario, proyectoId, formulacionId } = await preparar("esperando_revision");
    await registrarRevisionFormulacion({ formulacionId, aprobada: false, comentario: "Falta el presupuesto", revisorId: usuario });
    expect(await estadoDe(proyectoId)).toBe("en_formulacion");
  });

  it("cuenta la primera decisión y no revisa lo que los agentes siguen redactando", async () => {
    const { usuario, formulacionId } = await preparar("esperando_revision");
    await registrarRevisionFormulacion({ formulacionId, aprobada: false, comentario: "Ajusta", revisorId: usuario });
    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: true, edicionRevisada: 0, comentario: null, revisorId: usuario })).toBe(false);

    const enCurso = await preparar("redactando");
    expect(
      await registrarRevisionFormulacion({ formulacionId: enCurso.formulacionId, aprobada: true, edicionRevisada: 0, comentario: null, revisorId: enCurso.usuario }),
    ).toBe(false);
  });

  it("no aprueba mientras el PDF no refleja el documento, pero sí deja pedir ajustes", async () => {
    const { usuario, proyectoId, formulacionId } = await preparar("esperando_revision");
    await db.update(formulaciones).set({ edicionesDocumento: 1 }).where(eq(formulaciones.id, formulacionId));

    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: true, edicionRevisada: 1, comentario: null, revisorId: usuario })).toBe(false);
    expect(await estadoDe(proyectoId)).toBe("en_formulacion");

    await db.update(formulaciones).set({ pdfDeEdicion: 1 }).where(eq(formulaciones.id, formulacionId));
    // Un PDF recompilado antes del versionado conserva el dictamen original.
    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: true, edicionRevisada: 1, comentario: null, revisorId: usuario })).toBe(false);
    await db.update(formulaciones).set({ validacion: { edicion: 1, pasa: true, resumen: "Bien", observaciones: [] } }).where(eq(formulaciones.id, formulacionId));
    // La pantalla anterior sigue abierta aunque el PDF nuevo ya esté listo.
    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: true, edicionRevisada: 0, comentario: null, revisorId: usuario })).toBe(false);
    expect(await estadoDe(proyectoId)).toBe("en_formulacion");
    expect(await registrarRevisionFormulacion({ formulacionId, aprobada: true, edicionRevisada: 1, comentario: null, revisorId: usuario })).toBe(true);

    const otra = await preparar("esperando_revision");
    await db.update(formulaciones).set({ edicionesDocumento: 1 }).where(eq(formulaciones.id, otra.formulacionId));
    expect(await registrarRevisionFormulacion({ formulacionId: otra.formulacionId, aprobada: false, comentario: "Ajusta", revisorId: otra.usuario })).toBe(true);
  });
});
