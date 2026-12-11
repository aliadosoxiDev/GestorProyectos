import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { ideaciones, type MensajeIdea } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";
import { agregarMensajeIdea } from "./agregar-mensaje-idea";
import { crearIdeacion } from "./crear-ideacion";

async function preparar(estado: (typeof ideaciones.$inferSelect)["estado"], conversacion: MensajeIdea[] = []) {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "ideacion" });
  const ideacion = await crearIdeacion({ proyectoId: proyecto.id, iniciadaPor: usuario, indicaciones: null, basadaEn: null, respuestas: [] });
  await db.update(ideaciones).set({ estado, conversacion }).where(eq(ideaciones.id, ideacion.id));
  return ideacion.id;
}

const mensaje = (de: MensajeIdea["de"], hace = 0): MensajeIdea => ({
  id: crypto.randomUUID(),
  de,
  texto: de === "equipo" ? "¿De dónde sale la población?" : "Del DANE.",
  en: new Date(Date.now() - hace).toISOString(),
  autor: null,
  ajuste: null,
});

const conversacion = async (id: string) => (await db.select().from(ideaciones).where(eq(ideaciones.id, id)))[0].conversacion;

describe("agregarMensajeIdea contra Postgres", () => {
  it("agrega el mensaje del equipo y la respuesta de Hugo en orden", async () => {
    const id = await preparar("esperando_revision");
    const pregunta = mensaje("equipo");
    const respuesta = mensaje("hugo");

    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: pregunta })).toBe(true);
    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: respuesta })).toBe(true);

    expect(await conversacion(id)).toEqual([pregunta, respuesta]);
  });

  it("no deja escribir mientras Hugo contesta el mensaje anterior", async () => {
    const id = await preparar("aprobada", [mensaje("equipo")]);
    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: mensaje("equipo") })).toBe(false);
    expect(await conversacion(id)).toHaveLength(1);
  });

  it("deja escribir de nuevo si la respuesta de Hugo se perdió", async () => {
    const id = await preparar("esperando_revision", [mensaje("equipo", 20 * 60 * 1000)]);
    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: mensaje("equipo") })).toBe(true);
  });

  it("descarta la respuesta de Hugo si el equipo escribió otro mensaje mientras contestaba", async () => {
    const viejo = mensaje("equipo", 20 * 60 * 1000);
    const nuevo = mensaje("equipo");
    const id = await preparar("aprobada", [viejo, nuevo]);

    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: mensaje("hugo"), respondeA: viejo.id })).toBe(false);
    const respuesta = mensaje("hugo");
    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: respuesta, respondeA: nuevo.id })).toBe(true);
    expect(await conversacion(id)).toEqual([viejo, nuevo, respuesta]);
  });

  it("no agrega una segunda respuesta de Hugo al mismo mensaje", async () => {
    const pregunta = mensaje("equipo");
    const respuesta = mensaje("hugo");
    const id = await preparar("esperando_revision", [pregunta, respuesta]);

    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: mensaje("hugo"), respondeA: pregunta.id })).toBe(false);
    expect(await conversacion(id)).toEqual([pregunta, respuesta]);
  });

  it("no admite mensajes del equipo en una idea que no está propuesta", async () => {
    const id = await preparar("ideando");
    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: mensaje("equipo") })).toBe(false);
  });

  it("guarda el perfil editado junto con la respuesta de Hugo si la idea sigue en revisión", async () => {
    const pregunta = mensaje("equipo");
    const id = await preparar("esperando_revision", [pregunta]);
    const editado = { ...perfilBase, problema: "Sedes con daño estructural que las deja inservibles" };
    const respuesta: MensajeIdea = {
      ...mensaje("hugo"),
      edicion: [{ campo: "problema", indice: null, antes: perfilBase.problema, despues: editado.problema }],
    };

    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: respuesta, respondeA: pregunta.id, perfil: editado })).toBe(true);
    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, id));
    expect(fila.perfil).toEqual(editado);
    expect(fila.conversacion).toEqual([pregunta, respuesta]);
  });

  it("no toca el perfil ni agrega la respuesta si la idea ya se aprobó", async () => {
    const pregunta = mensaje("equipo");
    const id = await preparar("aprobada", [pregunta]);

    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: mensaje("hugo"), respondeA: pregunta.id, perfil: perfilBase })).toBe(false);
    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, id));
    expect(fila.perfil).toBeNull();
    expect(fila.conversacion).toEqual([pregunta]);
  });

  it("guarda el informe con lo que Hugo encontró junto con su respuesta, también en una idea aprobada", async () => {
    const pregunta = mensaje("equipo");
    const id = await preparar("aprobada", [pregunta]);
    const respuesta: MensajeIdea = {
      ...mensaje("hugo"),
      trabajo: { pasos: [{ tipo: "web", consulta: "población Mocoa" }], paginas: [{ url: "https://dane.gov.co/mocoa", titulo: null }] },
      hallazgos: [{ dato: "Mocoa tiene 45.000 habitantes.", url: "https://dane.gov.co/mocoa" }],
    };
    const informe = "## Encontrado al conversar con el equipo\n- Mocoa tiene 45.000 habitantes. Fuente: https://dane.gov.co/mocoa";

    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: respuesta, respondeA: pregunta.id, investigacion: informe })).toBe(true);
    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, id));
    expect(fila.investigacion).toBe(informe);
    expect(fila.conversacion).toEqual([pregunta, respuesta]);
  });

  it("guarda el dictamen del validador con la ficha si la idea sigue en revisión, y no si ya se aprobó", async () => {
    const dictamen = { resumen: "La idea está lista.", observaciones: [], pasa: true };
    const respuesta = (): MensajeIdea => ({ ...mensaje("hugo"), validacion: { dictamen, cambiosRevisados: 0 } });

    const pregunta = mensaje("equipo");
    const enRevision = await preparar("esperando_revision", [pregunta]);
    expect(await agregarMensajeIdea({ ideacionId: enRevision, mensaje: respuesta(), respondeA: pregunta.id, perfil: perfilBase, validacion: dictamen })).toBe(true);
    expect((await db.select().from(ideaciones).where(eq(ideaciones.id, enRevision)))[0].validacion).toEqual(dictamen);

    const otra = mensaje("equipo");
    const aprobada = await preparar("aprobada", [otra]);
    expect(await agregarMensajeIdea({ ideacionId: aprobada, mensaje: respuesta(), respondeA: otra.id, perfil: perfilBase, validacion: dictamen })).toBe(false);
    expect((await db.select().from(ideaciones).where(eq(ideaciones.id, aprobada)))[0].validacion).toBeNull();
  });

  it("no guarda el informe si la respuesta de Hugo se descarta", async () => {
    const viejo = mensaje("equipo", 20 * 60 * 1000);
    const id = await preparar("aprobada", [viejo, mensaje("equipo")]);

    expect(await agregarMensajeIdea({ ideacionId: id, mensaje: mensaje("hugo"), respondeA: viejo.id, investigacion: "## X" })).toBe(false);
    const [fila] = await db.select().from(ideaciones).where(eq(ideaciones.id, id));
    expect(fila.investigacion).toBeNull();
  });
});
