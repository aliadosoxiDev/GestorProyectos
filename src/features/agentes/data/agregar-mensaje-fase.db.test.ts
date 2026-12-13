import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { hilos, mensajesFase, type MensajeFase } from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { agregarMensajeFase } from "./agregar-mensaje-fase";
import { anotarAccionMensaje } from "./anotar-accion-mensaje";
import { listarMensajesFase } from "./listar-mensajes-fase";

// Cada mensaje un segundo después del anterior, para que el orden del hilo no dependa del azar.
let reloj = Date.now() - 5 * 60 * 1000;

async function preparar() {
  const usuario = await crearUsuario();
  const proyecto = await crearProyecto({ estado: "en_formulacion" });
  const hilo = await asegurarHiloPrincipal({ proyectoId: proyecto.id, fase: "formulacion", creadoPor: usuario });
  const mensaje = (de: MensajeFase["de"], extra: Partial<MensajeFase> = {}): MensajeFase => ({
    id: crypto.randomUUID(),
    hiloId: hilo.id,
    de,
    texto: de === "equipo" ? "¿Qué dijo el validador?" : "Dejó dos observaciones.",
    en: new Date((reloj += 1000)).toISOString(),
    autor: de === "equipo" ? usuario : null,
    respondeA: null,
    ...extra,
  });
  return { proyectoId: proyecto.id, hiloId: hilo.id, mensaje };
}

const delHilo = async (hiloId: string) =>
  (await db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, hiloId)).orderBy(asc(mensajesFase.createdAt))).map((f) => f.id);

describe("agregarMensajeFase contra Postgres", () => {
  it("agrega la pregunta y la respuesta en orden, con lo que traen, y mueve el hilo", async () => {
    const { proyectoId, hiloId, mensaje } = await preparar();
    const pregunta = mensaje("equipo");
    const respuesta = mensaje("hugo", { respondeA: pregunta.id, opciones: [{ etiqueta: "Redacta", mensaje: "Redacta otra versión" }] });

    expect(await agregarMensajeFase(pregunta)).toBe("agregado");
    expect(await agregarMensajeFase(respuesta)).toBe("agregado");
    expect(await delHilo(hiloId)).toEqual([pregunta.id, respuesta.id]);

    const leidos = await listarMensajesFase(proyectoId, "formulacion");
    expect(leidos.at(-1)).toEqual(respuesta);
    const [hilo] = await db.select().from(hilos).where(eq(hilos.id, hiloId));
    expect(hilo.updatedAt.toISOString()).toBe(respuesta.en);
  });

  it("no deja escribir mientras Hugo contesta y descarta una respuesta tardía", async () => {
    const { hiloId, mensaje } = await preparar();
    // La pregunta se escribió hace un momento: Hugo todavía la está contestando.
    const pregunta = mensaje("equipo", { en: new Date().toISOString() });
    expect(await agregarMensajeFase(pregunta)).toBe("agregado");
    expect(await agregarMensajeFase(mensaje("equipo", { en: new Date(Date.now() + 1000).toISOString() }))).toBe("descartado");

    // El equipo detuvo la respuesta: el aviso contesta la pregunta y la respuesta tardía de Hugo ya no entra.
    const detenida = mensaje("hugo", { respondeA: pregunta.id, error: true, en: new Date(Date.now() + 2000).toISOString() });
    expect(await agregarMensajeFase(detenida)).toBe("agregado");
    expect(await agregarMensajeFase(mensaje("hugo", { respondeA: pregunta.id, en: new Date(Date.now() + 3000).toISOString() }))).toBe("descartado");
    expect(await delHilo(hiloId)).toEqual([pregunta.id, detenida.id]);
  });

  it("anota cómo terminó la acción sin perder lo demás del mensaje", async () => {
    const { proyectoId, mensaje } = await preparar();
    const respuesta = mensaje("hugo", {
      opciones: [{ etiqueta: "Sí", mensaje: "Sí" }],
      accion: { tipo: "redactar", indicaciones: "Corrige la justificación", lanzada: null },
    });
    await agregarMensajeFase(respuesta);
    await anotarAccionMensaje(respuesta.id, { tipo: "redactar", indicaciones: "Corrige la justificación", lanzada: false, motivo: "Hugo ya está redactando" });

    const [leido] = await listarMensajesFase(proyectoId, "formulacion");
    expect(leido.opciones).toEqual(respuesta.opciones);
    expect(leido.accion).toEqual({ tipo: "redactar", indicaciones: "Corrige la justificación", lanzada: false, motivo: "Hugo ya está redactando" });
  });
});
