import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crearUsuario } from "@test/db/fixtures";
import { AVISO_DETENIDA } from "../detenida";
import { asegurarConversacion } from "./asegurar-conversacion";
import { guardarMensaje } from "./guardar-mensaje";
import { listarMensajes } from "./listar-mensajes";
import { detenerRespuesta, respuestaDetenida } from "./respuesta-detenida";

const texto = (t: string) => ({ type: "text" as const, text: t });
const respuesta = (t: string) => ({ id: randomUUID(), role: "assistant" as const, parts: [texto(t)] });

async function preparar() {
  const usuarioId = await crearUsuario();
  const conversacionId = randomUUID();
  await asegurarConversacion({ id: conversacionId, proyectoId: null, usuarioId, titulo: "Prueba" });
  const preguntar = async () => {
    const id = randomUUID();
    await guardarMensaje(conversacionId, { id, role: "user", parts: [texto("¿Qué falta?")] });
    return id;
  };
  const leer = async () => (await listarMensajes(conversacionId)).map((m) => m.parts.map((p) => (p.type === "text" ? p.text : p.type)));
  return { usuarioId, conversacionId, preguntar, leer };
}

describe("detener una respuesta del chat contra Postgres", () => {
  it("guarda lo que alcanzó a escribir después de su pregunta, aunque ya haya otra", async () => {
    const { usuarioId, conversacionId, preguntar, leer } = await preparar();
    const preguntaId = await preguntar();
    expect(await respuestaDetenida(preguntaId)).toBe(false);
    expect(await detenerRespuesta({ conversacionId, preguntaId, usuarioId })).toBe("detenida");
    expect(await respuestaDetenida(preguntaId)).toBe(true);

    await new Promise((r) => setTimeout(r, 5));
    const otra = await preguntar();
    await guardarMensaje(conversacionId, respuesta("A medias"), undefined, preguntaId);
    await guardarMensaje(conversacionId, respuesta("Completa"), undefined, otra);
    expect(await leer()).toEqual([["¿Qué falta?"], ["A medias", AVISO_DETENIDA], ["¿Qué falta?"], ["Completa"]]);
  });

  it("no detiene lo ya respondido, lo ajeno ni lo que aún no se guarda", async () => {
    const { usuarioId, conversacionId, preguntar, leer } = await preparar();
    const preguntaId = await preguntar();
    expect(await detenerRespuesta({ conversacionId, preguntaId, usuarioId: await crearUsuario() })).toBe("sin_pregunta");
    expect(await detenerRespuesta({ conversacionId, preguntaId: randomUUID(), usuarioId })).toBe("sin_pregunta");
    await guardarMensaje(conversacionId, respuesta("Listo"), undefined, preguntaId);
    expect(await detenerRespuesta({ conversacionId, preguntaId, usuarioId })).toBe("ya_respondida");
    expect(await leer()).toEqual([["¿Qué falta?"], ["Listo"]]);
  });
});
