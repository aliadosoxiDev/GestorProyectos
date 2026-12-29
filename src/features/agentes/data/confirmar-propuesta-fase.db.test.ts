import { describe, expect, it } from "vitest";
import type { MensajeFase } from "@/db/schema";
import { asegurarHiloPrincipal } from "@/features/conversaciones/data/asegurar-hilo-principal";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { agregarMensajeFase } from "./agregar-mensaje-fase";
import { confirmarPropuestaFase } from "./confirmar-propuesta-fase";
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
    texto: de === "equipo" ? "Redacta otra versión." : "Te propongo redactarla.",
    en: new Date((reloj += 1000)).toISOString(),
    autor: de === "equipo" ? usuario : null,
    respondeA: null,
    ...extra,
  });
  const propuesta = mensaje("hugo", {
    opciones: [{ etiqueta: "Sí", mensaje: "Sí" }],
    accion: { tipo: "redactar", indicaciones: "Corrige la justificación", confirmacion: null, lanzada: null },
  });
  await agregarMensajeFase(propuesta);
  return { usuario, proyectoId: proyecto.id, propuesta, mensaje };
}

describe("confirmarPropuestaFase contra Postgres", () => {
  it("deja quién la confirmó, una sola vez y sin perder lo demás del mensaje", async () => {
    const { usuario, proyectoId, propuesta } = await preparar();
    const datos = { proyectoId, fase: "formulacion" as const, mensajeId: propuesta.id, usuarioId: usuario };

    const confirmada = await confirmarPropuestaFase(datos);
    expect(confirmada.resultado).toBe("confirmada");
    if (confirmada.resultado !== "confirmada") return;
    expect(confirmada.accion.confirmacion?.por).toBe(usuario);

    const [leido] = await listarMensajesFase(proyectoId, "formulacion");
    expect(leido.opciones).toEqual(propuesta.opciones);
    expect(leido.accion).toEqual(confirmada.accion);

    // Dos clics o dos personas: la segunda ya no la lanza.
    expect((await confirmarPropuestaFase(datos)).resultado).toBe("no-aplica");
  });

  it("no confirma si la conversación siguió, ni desde otro proyecto o fase", async () => {
    const { usuario, proyectoId, propuesta, mensaje } = await preparar();
    const otro = await crearProyecto({ estado: "en_formulacion" });
    const base = { mensajeId: propuesta.id, usuarioId: usuario };
    expect((await confirmarPropuestaFase({ ...base, proyectoId: otro.id })).resultado).toBe("no-aplica");

    // El equipo escribió para ajustarla: la propuesta quedó atrás.
    expect(await agregarMensajeFase(mensaje("equipo", { texto: "Antes de redactar, ajusta las indicaciones." }))).toBe("agregado");
    expect((await confirmarPropuestaFase({ ...base, proyectoId })).resultado).toBe("vencida");
    const leida = (await listarMensajesFase(proyectoId, "formulacion")).find((m) => m.id === propuesta.id);
    expect(leida?.accion?.confirmacion).toBeNull();
  });

  it("guarda lo que la persona corrigió en la tarjeta", async () => {
    const { usuario, proyectoId, mensaje } = await preparar();
    const idear = mensaje("hugo", {
      accion: { tipo: "idear", indicaciones: "Son 176 sedes", cambios: [{ dato: "Sedes", antes: null, despues: "176", fuente: null }], confirmacion: null, lanzada: null },
    });
    await agregarMensajeFase(idear);
    const confirmada = await confirmarPropuestaFase({ proyectoId, mensajeId: idear.id, usuarioId: usuario, correcciones: [{ fila: 0, valor: "175" }] });
    if (confirmada.resultado !== "confirmada") throw new Error(confirmada.resultado);
    expect(confirmada.accion.cambios).toEqual([{ dato: "Sedes", antes: null, despues: "175", fuente: null, propuesto: "176" }]);
    const leida = (await listarMensajesFase(proyectoId, "formulacion")).find((m) => m.id === idear.id);
    expect(leida?.accion?.indicaciones).toContain("Sedes: 175 (no 176)");
  });
});
