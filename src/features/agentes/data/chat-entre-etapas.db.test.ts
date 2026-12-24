import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { mensajesFase, mensajesHilo, type MensajeFase, type MensajeIdea } from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { asegurarHiloProyecto } from "@/features/conversaciones/data/asegurar-hilo-proyecto";
import { buscarHilos } from "@/features/conversaciones/data/buscar-hilos";
import { obtenerTurno } from "@/features/conversaciones/data/obtener-turno";
import { agregarMensajeHilo } from "@/features/ideacion/data/agregar-mensaje-hilo";
import { listarHistorialHilo } from "@/features/ideacion/data/listar-historial-hilo";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { agregarMensajeFase } from "./agregar-mensaje-fase";
import { listarMensajesHiloFase } from "./listar-mensajes-hilo-fase";

async function preparar() {
  const usuario = await crearUsuario();
  const { id: proyectoId } = await crearProyecto({ estado: "expediente" });
  const { id: hiloId } = await asegurarHiloPrincipal({ proyectoId, fase: "ideacion", creadoPor: usuario });
  const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  const deFase = (de: MensajeFase["de"], min: number, extra: Partial<MensajeFase> = {}): MensajeFase => ({
    id: crypto.randomUUID(), hiloId, de, texto: "x", en: hace(min), autor: de === "equipo" ? usuario : null, respondeA: null, etapa: "estructuracion", ...extra,
  });
  const deIdea = (de: MensajeIdea["de"], min: number, extra: Partial<MensajeIdea> = {}): MensajeIdea => ({
    id: crypto.randomUUID(), de, texto: "x", en: hace(min), autor: de === "equipo" ? usuario : null, ajuste: null, ...extra,
  });
  return { usuario, proyectoId, hiloId, deFase, deIdea };
}

describe("un chat que sigue de Ideación a las otras etapas, contra Postgres", () => {
  it("el principal es el de Ideación, y con varios, el de la etapa más avanzada", async () => {
    const { usuario, proyectoId, hiloId } = await preparar();
    const pedir = () => asegurarHiloProyecto({ proyectoId, fase: "estructuracion", creadoPor: usuario });
    expect((await pedir()).id).toBe(hiloId);
    const anterior = await asegurarHiloPrincipal({ proyectoId, fase: "formulacion", creadoPor: usuario });
    expect((await pedir()).id).toBe(anterior.id);
  });

  it("Hugo relee lo de las dos etapas en orden, también si el proyecto vuelve a Ideación", async () => {
    const { hiloId, deFase, deIdea } = await preparar();
    await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: deIdea("equipo", 60, { texto: "Son 50 sedes" }) });
    await agregarMensajeFase(deFase("equipo", 30, { texto: "Evalúa" }));
    expect((await listarMensajesHiloFase(hiloId)).map((m) => [m.texto, m.etapa])).toEqual([
      ["Son 50 sedes", "ideacion"],
      ["Evalúa", "estructuracion"],
    ]);
    expect((await listarHistorialHilo(hiloId, null)).map((m) => m.texto)).toEqual(["Son 50 sedes", "[Cuando el proyecto estaba en una etapa posterior] Evalúa"]);
  });

  it("no abre dos respuestas a la vez si se cambia de etapa mientras Hugo contesta", async () => {
    const { hiloId, deFase, deIdea } = await preparar();
    const pregunta = deIdea("equipo", 1);
    expect(await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: pregunta })).toBe("agregado");
    expect(await agregarMensajeFase(deFase("equipo", 0))).toBe("descartado");
    expect(await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: deIdea("hugo", 0, { respondeA: pregunta.id }) })).toBe("agregado");
    expect(await agregarMensajeFase(deFase("equipo", -0.1))).toBe("agregado");
  });

  it("la memoria encuentra el turno de cada etapa en el mismo chat", async () => {
    const { proyectoId, hiloId, deFase, deIdea } = await preparar();
    const enIdea = deIdea("equipo", 60);
    const enFase = deFase("equipo", 30);
    await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: enIdea });
    await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: deIdea("hugo", 59, { respondeA: enIdea.id, texto: "De la idea" }) });
    await agregarMensajeFase(enFase);
    await agregarMensajeFase(deFase("hugo", 29, { respondeA: enFase.id, texto: "Del expediente" }));
    expect(await obtenerTurno(proyectoId, hiloId, enIdea.id)).toMatchObject({ fase: "ideacion", hugo: "De la idea" });
    expect(await obtenerTurno(proyectoId, hiloId, enFase.id)).toMatchObject({ fase: "estructuracion", hugo: "Del expediente" });
  });

  it("busca en el chat abierto solo lo que Hugo ya no relee", async () => {
    const { proyectoId, hiloId, deFase, deIdea } = await preparar();
    await agregarMensajeHilo({ hiloId, ideacionId: null, mensaje: deIdea("equipo", 300, { texto: "Meta rural del 50%" }) });
    const filas = (n: number, desde: number) =>
      Array.from({ length: n }, (_, i) => deFase("hugo", desde - i, { texto: "Sector rural" })).map((m) => ({
        id: m.id, hiloId, de: m.de, texto: m.texto, datos: { etapa: m.etapa }, createdAt: new Date(m.en),
      }));
    await db.insert(mensajesFase).values(filas(39, 200));
    expect(await buscarHilos(proyectoId, hiloId, "rural")).toEqual([]);
    await db.insert(mensajesFase).values(filas(1, 100));
    expect(await buscarHilos(proyectoId, hiloId, "rural")).toMatchObject([{ fase: "ideacion", fragmento: "Meta rural del 50%" }]);
    expect(await db.select().from(mensajesHilo)).toHaveLength(1);
  });
});
