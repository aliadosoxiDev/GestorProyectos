import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";
import { db } from "@/db";
import { adjuntosChat, mensajesFase, type MensajeFase } from "@/db/schema";
import { crearHilo } from "@/features/conversaciones/data/crear-hilo";
import { eliminarDocumento } from "@/features/expediente/data/eliminar-documento";
import { agregarMensajeFase } from "./agregar-mensaje-fase";
import { anotarAdjuntoEnExpediente } from "./anotar-adjunto-en-expediente";
import { borrarAdjuntosSinEnviar } from "./borrar-adjuntos-sin-enviar";
import { crearAdjunto } from "./crear-adjunto";
import { listarAdjuntosHilo } from "./listar-adjuntos-hilo";
import { listarAdjuntosProyecto } from "./listar-adjuntos-proyecto";
import { obtenerAdjunto } from "./obtener-adjunto";

async function preparar() {
  const autor = await crearUsuario();
  const { id: proyectoId } = await crearProyecto();
  const hiloId = crypto.randomUUID();
  await crearHilo({ id: hiloId, proyectoId, fase: "estructuracion", titulo: "Chat", creadoPor: autor });
  const adjunto = (nombre: string, subidoPor = autor) =>
    crearAdjunto({ proyectoId, nombre, storagePath: `${proyectoId}/chat/${crypto.randomUUID()}`, mimeType: "application/pdf", tamanoBytes: 10, sha256: null, subidoPor });
  const mensaje = (): MensajeFase => ({ id: crypto.randomUUID(), hiloId, de: "equipo", texto: "Mira", en: new Date().toISOString(), autor, respondeA: null });
  return { proyectoId, hiloId, adjunto, mensaje };
}

describe("adjuntos de un chat contra Postgres", () => {
  it("salen con su mensaje y antes de enviarse no los ve nadie", async () => {
    const { proyectoId, hiloId, adjunto, mensaje } = await preparar();
    const id = await adjunto("cuadro.pdf");
    expect(await listarAdjuntosProyecto(proyectoId)).toEqual([]);
    expect(await obtenerAdjunto(proyectoId, id)).toBeNull();

    const m = mensaje();
    expect(await agregarMensajeFase(m, undefined, { proyectoId, ids: [id] })).toBe("agregado");
    expect(await listarAdjuntosProyecto(proyectoId)).toEqual([{ id, mensajeId: m.id, nombre: "cuadro.pdf", enExpediente: null }]);
    expect((await listarAdjuntosHilo(hiloId)).map((a) => a.id)).toEqual([id]);
  });

  it("si un archivo es de otra persona, de otro proyecto o ya se envió, no se guarda ni el mensaje", async () => {
    const a = await preparar();
    const b = await preparar();
    const ajeno = await a.adjunto("ajeno.pdf", await crearUsuario());
    const deOtro = await b.adjunto("otro.pdf");
    const propio = await a.adjunto("propio.pdf");
    for (const id of [ajeno, deOtro]) {
      await expect(agregarMensajeFase(a.mensaje(), undefined, { proyectoId: a.proyectoId, ids: [propio, id] })).rejects.toThrow("ya no está disponible");
    }
    expect(await db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, a.hiloId))).toHaveLength(0);
    expect(await listarAdjuntosHilo(a.hiloId)).toEqual([]);

    await agregarMensajeFase(a.mensaje(), undefined, { proyectoId: a.proyectoId, ids: [propio] });
    const contestado = (await db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, a.hiloId)))[0];
    await agregarMensajeFase({ ...a.mensaje(), de: "hugo", autor: null, respondeA: contestado.id });
    await expect(agregarMensajeFase(a.mensaje(), undefined, { proyectoId: a.proyectoId, ids: [propio] })).rejects.toThrow("ya no está disponible");
  });

  it("dice que está en el expediente mientras el documento siga ahí", async () => {
    const { proyectoId, adjunto, mensaje } = await preparar();
    const id = await adjunto("acta.pdf");
    await agregarMensajeFase(mensaje(), undefined, { proyectoId, ids: [id] });
    const documento = await crearDocumentoConVersion(proyectoId, "Acta.pdf", "a".repeat(64));
    await anotarAdjuntoEnExpediente(id, documento.id);
    expect((await obtenerAdjunto(proyectoId, id))?.enExpediente).toBe("Acta.pdf");
    await eliminarDocumento(proyectoId, documento.id);
    expect((await obtenerAdjunto(proyectoId, id))?.enExpediente).toBeNull();
  });

  it("borra los que llevan rato sin enviarse y conserva los enviados y los recientes", async () => {
    const { proyectoId, adjunto, mensaje } = await preparar();
    const [enviado, viejo, reciente] = [await adjunto("a.pdf"), await adjunto("b.pdf"), await adjunto("c.pdf")];
    await agregarMensajeFase(mensaje(), undefined, { proyectoId, ids: [enviado] });
    for (const id of [enviado, viejo]) await db.update(adjuntosChat).set({ createdAt: new Date("2026-01-01") }).where(eq(adjuntosChat.id, id));
    expect(await borrarAdjuntosSinEnviar(new Date("2026-06-01"))).toHaveLength(1);
    const quedan = (await db.select({ id: adjuntosChat.id }).from(adjuntosChat)).map((f) => f.id);
    expect(quedan.sort()).toEqual([enviado, reciente].sort());
  });
});
