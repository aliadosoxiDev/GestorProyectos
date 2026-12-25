import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones, propuestasCriterios, proyectos, type PerfilIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { aprobarPropuesta } from "./aprobar-propuesta";
import { crearPropuesta } from "./crear-propuesta";
import { criteriosDeProyecto } from "./criterios-de-proyecto";
import { descartarPropuesta } from "./descartar-propuesta";
import { editarCriterios } from "./editar-criterios";
import { cerrarPropuestaSinCambios } from "./cerrar-propuesta-sin-cambios";
import { guardarPropuestaLista } from "./guardar-propuesta-lista";
import { marcarPropuestaFallida } from "./marcar-propuesta-fallida";
import { obtenerCriteriosLinea } from "./obtener-criterios-linea";
import { obtenerPendienteLinea } from "./obtener-pendiente-linea";
import { obtenerPropuesta } from "./obtener-propuesta";
import { vencerPropuestas } from "./vencer-propuestas";

async function propuestaLista(usuario: string, documento: string, revisionBase: number, reemplaza: string | null = null) {
  const id = await crearPropuesta({ linea: "transporte", documento, tituloDocumento: documento, solicitadoPor: usuario });
  if (!id) throw new Error("Ya había una en curso");
  await guardarPropuestaLista({
    id,
    contenido: `## Requisitos que la lista de chequeo no pide\n\n- Plan de residuos (de: ${documento})`,
    resumen: "- Agrega el plan de residuos",
    fuentes: [documento],
    revisionBase,
    reemplaza,
  });
  return id;
}

describe("criterios por línea contra Postgres", () => {
  it("una sola propuesta en curso por línea", async () => {
    const usuario = await crearUsuario();
    const datos = { linea: "transporte" as const, documento: "via-a", tituloDocumento: "Vía A", solicitadoPor: usuario };
    expect(await crearPropuesta(datos)).not.toBeNull();
    expect(await crearPropuesta({ ...datos, documento: "via-b" })).toBeNull();
    expect(await crearPropuesta({ ...datos, linea: "educacion" })).not.toBeNull();
  });

  it("una lectura detenida no guarda, conserva la pendiente y libera la línea", async () => {
    const usuario = await crearUsuario();
    const datos = { linea: "transporte" as const, documento: "via-b", tituloDocumento: "Vía B", solicitadoPor: usuario };
    const pendiente = await propuestaLista(usuario, "via-a", 0);
    const id = (await crearPropuesta(datos))!;
    expect(await marcarPropuestaFallida(id, "detenida")).toBe(true);
    expect(await marcarPropuestaFallida(id, "otra vez")).toBe(false);

    expect(await guardarPropuestaLista({ id, contenido: "tarde", resumen: "", fuentes: [], revisionBase: 0, reemplaza: pendiente })).toBe(false);
    await cerrarPropuestaSinCambios(id, "tarde");
    expect(await obtenerPropuesta(id)).toMatchObject({ estado: "fallida", error: "detenida", contenido: null });
    expect((await obtenerPropuesta(pendiente))?.estado).toBe("pendiente");
    expect(await crearPropuesta(datos)).not.toBeNull();
  });

  it("vence solo las lecturas perdidas de la línea", async () => {
    const usuario = await crearUsuario();
    const limite = new Date("2026-12-10");
    const crear = async (linea: "transporte" | "educacion", createdAt: Date) => {
      const id = (await crearPropuesta({ linea, documento: "via", tituloDocumento: "Vía", solicitadoPor: usuario }))!;
      await db.update(propuestasCriterios).set({ createdAt }).where(eq(propuestasCriterios.id, id));
      return id;
    };
    const perdida = await crear("transporte", new Date("2026-12-09"));
    const ajena = await crear("educacion", new Date("2026-12-09"));
    expect(await vencerPropuestas("transporte", limite)).toEqual([perdida]);
    expect((await obtenerPropuesta(ajena))?.estado).toBe("en_curso");
    await crear("transporte", new Date("2026-12-11"));
    expect(await vencerPropuestas("transporte", limite)).toEqual([]);
  });

  it("aprobar crea los criterios y los agentes del proyecto de la línea los leen", async () => {
    const usuario = await crearUsuario();
    const proyecto = await crearProyecto({ lineaInversion: "transporte" });
    expect(await criteriosDeProyecto(proyecto.id)).toEqual({ linea: "transporte", contenido: null });

    const id = await propuestaLista(usuario, "via-a", 0);
    expect(await aprobarPropuesta({ id, contenido: "## Corregido por el equipo", revisadoPor: usuario })).toBe("aprobada");

    expect(await obtenerCriteriosLinea("transporte")).toMatchObject({ contenido: "## Corregido por el equipo", revision: 1, fuentes: ["via-a"] });
    expect(await criteriosDeProyecto(proyecto.id)).toEqual({ linea: "transporte", contenido: "## Corregido por el equipo" });
    expect(await aprobarPropuesta({ id, contenido: "otra vez", revisadoPor: usuario })).toBe("no_pendiente");
  });

  it("en ideación, sin línea en el proyecto, vale la de la última idea con perfil", async () => {
    const usuario = await crearUsuario();
    await editarCriterios({ linea: "educacion", revision: 0, contenido: "## Dotar sedes completas", actualizadoPor: usuario });
    const { id: proyectoId } = await crearProyecto();
    await db.update(proyectos).set({ lineaInversion: null }).where(eq(proyectos.id, proyectoId));
    expect(await criteriosDeProyecto(proyectoId)).toEqual({ linea: null, contenido: null });

    const perfil = (lineaInversion: "educacion" | "transporte") => ({ clasificacion: { lineaInversion } }) as PerfilIdea;
    await db.insert(ideaciones).values([
      { proyectoId, estado: "rechazada", perfil: perfil("transporte"), createdAt: new Date("2026-12-01") },
      { proyectoId, estado: "esperando_revision", perfil: perfil("educacion"), createdAt: new Date("2026-12-02") },
      { proyectoId, createdAt: new Date("2026-12-03") },
    ]);
    expect(await criteriosDeProyecto(proyectoId)).toEqual({ linea: "educacion", contenido: "## Dotar sedes completas" });

    const conLinea = await crearProyecto({ lineaInversion: "transporte" });
    await db.insert(ideaciones).values({ proyectoId: conLinea.id, estado: "esperando_revision", perfil: perfil("educacion") });
    expect(await criteriosDeProyecto(conLinea.id)).toEqual({ linea: "transporte", contenido: null });
  });

  it("la propuesta nueva reemplaza a la pendiente de la que partió", async () => {
    const usuario = await crearUsuario();
    const primera = await propuestaLista(usuario, "via-a", 0);
    expect((await obtenerPendienteLinea("transporte", crypto.randomUUID()))?.id).toBe(primera);

    const segunda = await propuestaLista(usuario, "via-b", 0, primera);
    expect((await obtenerPropuesta(primera))?.estado).toBe("reemplazada");
    expect((await obtenerPropuesta(segunda))?.estado).toBe("pendiente");
  });

  it("no aprueba una propuesta hecha sobre criterios que el equipo editó después", async () => {
    const usuario = await crearUsuario();
    expect(await editarCriterios({ linea: "transporte", revision: 0, contenido: "## A mano", actualizadoPor: usuario })).toBe(true);
    const id = await propuestaLista(usuario, "via-a", 1);

    expect(await editarCriterios({ linea: "transporte", revision: 1, contenido: "## Otra edición", actualizadoPor: usuario })).toBe(true);
    // Una edición con la revisión vieja tampoco pisa la nueva.
    expect(await editarCriterios({ linea: "transporte", revision: 1, contenido: "## Vieja", actualizadoPor: usuario })).toBe(false);

    expect(await aprobarPropuesta({ id, contenido: "## Propuesta", revisadoPor: usuario })).toBe("desactualizada");
    expect(await obtenerCriteriosLinea("transporte")).toMatchObject({ contenido: "## Otra edición", revision: 2 });
    expect(await descartarPropuesta(id, usuario)).toBe(true);
    expect(await descartarPropuesta(id, usuario)).toBe(false);
  });
});
