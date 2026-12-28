import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones, mensajesFase, proyectos, type MensajeFase } from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearIdeacion } from "@/features/ideacion/data/crear-ideacion";
import { listarMensajesIdeacion } from "@/features/ideacion/data/listar-mensajes-ideacion";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { NOTA_EDICION_NO_GUARDADA } from "../domain/edicion";
import { agregarMensajeFase } from "./agregar-mensaje-fase";
import { deshacerEdicionFase } from "./deshacer-edicion-fase";

const NUEVO = "Sedes con daño estructural que las deja inservibles";
const editado = { ...perfilBase, problema: NUEVO };
const dictamen = { pasa: true, resumen: "Lista.", observaciones: [] };

async function preparar(estado: "esperando_revision" | "aprobada" = "esperando_revision") {
  const usuario = await crearUsuario();
  const { id: proyectoId } = await crearProyecto({ estado: "ideacion" });
  const { id: hiloId } = await asegurarHiloPrincipal({ proyectoId, fase: "ideacion", creadoPor: usuario });
  const { id: ideacionId } = await crearIdeacion({ proyectoId, iniciadaPor: usuario, indicaciones: null, basadaEn: null, respuestas: [], hiloId });
  await db.update(ideaciones).set({ estado, perfil: perfilBase }).where(eq(ideaciones.id, ideacionId));
  const respuesta: MensajeFase = {
    id: crypto.randomUUID(), hiloId, de: "hugo", texto: "Lo reescribí.", en: new Date().toISOString(), autor: null, respondeA: null, etapa: "ideacion", ideacionId,
    edicion: [{ tipo: "idea", ideacionId, cambios: [{ campo: "problema", indice: null, antes: perfilBase.problema, despues: NUEVO }] }],
  };
  const idea = { ideacionId, perfil: { base: perfilBase, nuevo: editado }, validacion: { dictamen, perfil: editado }, investigacion: "Informe con lo nuevo" };
  return { usuario, proyectoId, ideacionId, respuesta, idea };
}

const ideaDe = async (id: string) => (await db.select().from(ideaciones).where(eq(ideaciones.id, id)))[0];
const mensajeDe = async (id: string) => (await db.select().from(mensajesFase).where(eq(mensajesFase.id, id)))[0];

describe("la ficha de la idea en el chat común, contra Postgres", () => {
  it("guarda la ficha, el dictamen y el informe con la respuesta, y se deshace", async () => {
    const { usuario, proyectoId, ideacionId, respuesta, idea } = await preparar();
    expect(await agregarMensajeFase(respuesta, idea)).toBe("agregado");
    expect(await ideaDe(ideacionId)).toMatchObject({ perfil: editado, perfilValidado: editado, validacion: dictamen, investigacion: "Informe con lo nuevo" });
    expect(await mensajeDe(respuesta.id)).toMatchObject({ ideacionId, texto: "Lo reescribí.", datos: { etapa: "ideacion", edicion: respuesta.edicion } });

    const deshecho = await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario });
    expect(deshecho.resultado).toBe("deshecha");
    expect((await ideaDe(ideacionId)).perfil).toEqual(perfilBase);
    expect((await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario })).resultado).toBe("no-aplica");
  });

  it("no pisa una ficha que otro cambió mientras Hugo contestaba, y lo dice", async () => {
    const { ideacionId, respuesta, idea } = await preparar();
    const deOtro = { ...perfilBase, problema: "Lo cambió otra persona" };
    await db.update(ideaciones).set({ perfil: deOtro }).where(eq(ideaciones.id, ideacionId));
    await agregarMensajeFase(respuesta, idea);
    expect(await ideaDe(ideacionId)).toMatchObject({ perfil: deOtro, validacion: null, investigacion: "Informe con lo nuevo" });
    const guardado = await mensajeDe(respuesta.id);
    expect(guardado.datos.edicion).toBeUndefined();
    expect(guardado.texto).toContain(NOTA_EDICION_NO_GUARDADA);
  });

  it("no cambia una idea aprobada, ni al guardar ni al deshacer", async () => {
    const aprobada = await preparar("aprobada");
    await agregarMensajeFase(aprobada.respuesta, aprobada.idea);
    expect((await ideaDe(aprobada.ideacionId)).perfil).toEqual(perfilBase);

    const { usuario, proyectoId, ideacionId, respuesta, idea } = await preparar();
    await agregarMensajeFase(respuesta, idea);
    await db.update(ideaciones).set({ estado: "aprobada" }).where(eq(ideaciones.id, ideacionId));
    expect((await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario })).resultado).toBe("reemplazada");
    expect((await ideaDe(ideacionId)).perfil).toEqual(editado);
  });

  /** El turno de `preparar`, pero con un cambio que solo toca el nombre. */
  async function prepararNombre() {
    const base = await preparar("aprobada");
    const nombre = "Dotación escolar en 12 municipios";
    const renombrada = { ...perfilBase, nombre };
    const respuesta: MensajeFase = {
      ...base.respuesta,
      edicion: [{ tipo: "idea", ideacionId: base.ideacionId, cambios: [{ campo: "nombre", indice: null, antes: perfilBase.nombre, despues: nombre }] }],
    };
    return { ...base, renombrada, respuesta, idea: { ideacionId: base.ideacionId, perfil: { base: perfilBase, nuevo: renombrada } } };
  }

  it("cambia solo el nombre de una idea aprobada, que sigue aprobada, y se deshace", async () => {
    const { usuario, proyectoId, ideacionId, respuesta, idea, renombrada } = await prepararNombre();
    await agregarMensajeFase(respuesta, idea);
    expect(await ideaDe(ideacionId)).toMatchObject({ estado: "aprobada", perfil: renombrada });
    expect((await mensajeDe(respuesta.id)).datos.edicion).toEqual(respuesta.edicion);

    expect((await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario })).resultado).toBe("deshecha");
    expect(await ideaDe(ideacionId)).toMatchObject({ estado: "aprobada", perfil: perfilBase });
  });

  it("no cambia ni deshace el nombre de la idea aprobada si el proyecto ya salió de Ideación", async () => {
    const tarde = await prepararNombre();
    await db.update(proyectos).set({ estado: "expediente" }).where(eq(proyectos.id, tarde.proyectoId));
    await agregarMensajeFase(tarde.respuesta, tarde.idea);
    expect((await ideaDe(tarde.ideacionId)).perfil).toEqual(perfilBase);

    const { usuario, proyectoId, ideacionId, respuesta, idea, renombrada } = await prepararNombre();
    await agregarMensajeFase(respuesta, idea);
    await db.update(proyectos).set({ estado: "expediente" }).where(eq(proyectos.id, proyectoId));
    expect((await deshacerEdicionFase({ proyectoId, mensajeId: respuesta.id, usuarioId: usuario })).resultado).toBe("reemplazada");
    expect((await ideaDe(ideacionId)).perfil).toEqual(renombrada);
  });

  it("una respuesta descartada no toca la idea", async () => {
    const { ideacionId, respuesta, idea } = await preparar();
    expect(await agregarMensajeFase({ ...respuesta, respondeA: crypto.randomUUID() }, idea)).toBe("descartado");
    expect((await ideaDe(ideacionId)).perfil).toEqual(perfilBase);
  });

  it("la ficha lee lo que se habló en el chat común, y un aviso de error queda sobre la misma versión", async () => {
    const { ideacionId, respuesta, idea, usuario } = await preparar();
    await agregarMensajeFase(respuesta, idea);
    const pregunta: MensajeFase = { ...respuesta, id: crypto.randomUUID(), de: "equipo", texto: "¿Y esto?", autor: usuario, edicion: undefined, en: new Date(Date.now() + 10).toISOString() };
    await agregarMensajeFase(pregunta);
    const aviso: MensajeFase = { hiloId: pregunta.hiloId, id: crypto.randomUUID(), de: "hugo" as const, texto: "No pude", autor: null, respondeA: pregunta.id, error: true, en: new Date(Date.now() + 20).toISOString() };
    expect(await agregarMensajeFase(aviso)).toBe("agregado");
    expect((await mensajeDe(aviso.id)).datos.etapa).toBe("ideacion");

    const leidos = await listarMensajesIdeacion(ideacionId);
    expect(leidos.map((m) => m.texto)).toEqual(["Lo reescribí.", "¿Y esto?", "No pude"]);
    expect(leidos[0].edicion).toEqual([{ campo: "problema", indice: null, antes: perfilBase.problema, despues: NUEVO }]);
  });
});
