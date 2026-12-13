import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones, mensajesHilo, type MensajeIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { filaAMensaje } from "@/features/conversaciones/mensajes-hilo";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearHilo } from "@/features/conversaciones/data/crear-hilo";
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

/** Una idea con su hilo principal, que ya tiene los mensajes de `conversacion`, y opcionalmente otro hilo con `aparte`. */
async function preparar(estado: (typeof ideaciones.$inferSelect)["estado"], conversacion: MensajeIdea[], aparte: MensajeIdea[] = []) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const principal = await asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "ideacion", creadoPor: usuario });
  const otro = crypto.randomUUID();
  await crearHilo({ id: otro, proyectoId: proyecto.id, fase: "ideacion", titulo: "Aparte", creadoPor: usuario });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null, respuestas: [] });
  await db.update(ideaciones).set({ estado, perfil: editado }).where(eq(ideaciones.id, ideacion.id));
  // El orden del arreglo es el del hilo: cada mensaje un segundo después del anterior, hace unos minutos.
  let reloj = Date.now() - 5 * 60 * 1000;
  const insertar = (hiloId: string, m: MensajeIdea) =>
    db.insert(mensajesHilo).values({
      id: m.id,
      hiloId,
      ideacionId: ideacion.id,
      de: m.de,
      texto: m.texto,
      datos: { ajuste: null, ...(m.edicion && { edicion: m.edicion }) },
      createdAt: new Date((reloj += 1000)),
    });
  for (const m of conversacion) await insertar(principal.id, m);
  for (const m of aparte) await insertar(otro, m);
  return { id: ideacion.id, usuario };
}

const fila = async (id: string) => (await db.select().from(ideaciones).where(eq(ideaciones.id, id)))[0];
const mensajes = async (id: string) =>
  (await db.select().from(mensajesHilo).where(eq(mensajesHilo.ideacionId, id)).orderBy(asc(mensajesHilo.createdAt))).map(filaAMensaje);

describe("deshacerEdicionIdea contra Postgres", () => {
  const edicion = [{ campo: "problema", indice: null, antes: perfilBase.problema, despues: NUEVO }];

  it("devuelve el perfil al texto anterior y marca quién lo deshizo", async () => {
    const respuesta = mensaje("hugo", { edicion });
    const { id, usuario } = await preparar("esperando_revision", [mensaje("equipo"), respuesta]);

    expect(await deshacerEdicionIdea({ ideacionId: id, mensajeId: respuesta.id, usuarioId: usuario })).toBe("deshecha");
    const despues = await fila(id);
    expect(despues.perfil).toEqual(perfilBase);
    expect((await mensajes(id)).at(-1)).toMatchObject({ deshecha: { por: usuario }, edicion });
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

    const otraRespuesta = mensaje("hugo", { edicion });
    const contestando = await preparar("esperando_revision", [mensaje("equipo"), otraRespuesta, mensaje("equipo")]);
    expect(await deshacerEdicionIdea({ ideacionId: contestando.id, mensajeId: otraRespuesta.id, usuarioId: contestando.usuario })).toBe("no-aplica");
    expect((await fila(contestando.id)).perfil).toEqual(editado);
  });

  it("no deshace mientras Hugo contesta en otro hilo: su respuesta guardaría la ficha que leyó", async () => {
    const respuesta = mensaje("hugo", { edicion });
    const { id, usuario } = await preparar("esperando_revision", [mensaje("equipo"), respuesta], [mensaje("equipo")]);
    expect(await deshacerEdicionIdea({ ideacionId: id, mensajeId: respuesta.id, usuarioId: usuario })).toBe("no-aplica");
    expect((await fila(id)).perfil).toEqual(editado);
  });
});
