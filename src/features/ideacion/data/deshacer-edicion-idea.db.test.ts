import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones, type MensajeIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { crearIdeacion } from "./crear-ideacion";
import { deshacerEdicionIdea } from "./deshacer-edicion-idea";

const NUEVO = "Sedes con daño estructural que las deja inservibles";
const editado = { ...perfilBase, problema: NUEVO };

const mensaje = (de: MensajeIdea["de"], extra: Partial<MensajeIdea> = {}): MensajeIdea => ({
  id: crypto.randomUUID(),
  de,
  texto: de === "equipo" ? "Reescribe el problema" : "Lo reescribo.",
  en: new Date().toISOString(),
  autor: null,
  ajuste: null,
  ...extra,
});

async function preparar(estado: (typeof ideaciones.$inferSelect)["estado"], conversacion: MensajeIdea[]) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null, respuestas: [] });
  await db.update(ideaciones).set({ estado, conversacion, perfil: editado }).where(eq(ideaciones.id, ideacion.id));
  return { id: ideacion.id, usuario };
}

const fila = async (id: string) => (await db.select().from(ideaciones).where(eq(ideaciones.id, id)))[0];

describe("deshacerEdicionIdea contra Postgres", () => {
  const edicion = [{ campo: "problema", indice: null, antes: perfilBase.problema, despues: NUEVO }];

  it("devuelve el perfil al texto anterior y marca quién lo deshizo", async () => {
    const respuesta = mensaje("hugo", { edicion });
    const { id, usuario } = await preparar("esperando_revision", [mensaje("equipo"), respuesta]);

    expect(await deshacerEdicionIdea({ ideacionId: id, mensajeId: respuesta.id, usuarioId: usuario })).toBe("deshecha");
    const despues = await fila(id);
    expect(despues.perfil).toEqual(perfilBase);
    expect(despues.conversacion.at(-1)?.deshecha).toMatchObject({ por: usuario });
    // Una segunda vez ya no aplica.
    expect(await deshacerEdicionIdea({ ideacionId: id, mensajeId: respuesta.id, usuarioId: usuario })).toBe("no-aplica");
  });

  it("avisa si los campos ya cambiaron después", async () => {
    const respuesta = mensaje("hugo", { edicion: [{ ...edicion[0], despues: "Otro texto que ya no está" }] });
    const { id, usuario } = await preparar("esperando_revision", [mensaje("equipo"), respuesta]);
    expect(await deshacerEdicionIdea({ ideacionId: id, mensajeId: respuesta.id, usuarioId: usuario })).toBe("reemplazada");
    expect((await fila(id)).perfil).toEqual(editado);
  });

  it("no deshace en una idea aprobada ni mientras Hugo contesta", async () => {
    const respuesta = mensaje("hugo", { edicion });
    const aprobada = await preparar("aprobada", [mensaje("equipo"), respuesta]);
    expect(await deshacerEdicionIdea({ ideacionId: aprobada.id, mensajeId: respuesta.id, usuarioId: aprobada.usuario })).toBe("no-aplica");

    const contestando = await preparar("esperando_revision", [mensaje("equipo"), respuesta, mensaje("equipo")]);
    expect(await deshacerEdicionIdea({ ideacionId: contestando.id, mensajeId: respuesta.id, usuarioId: contestando.usuario })).toBe("no-aplica");
    expect((await fila(contestando.id)).perfil).toEqual(editado);
  });
});
