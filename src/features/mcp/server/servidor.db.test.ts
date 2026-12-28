import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { db } from "@/db";
import { hilos, mensajesFase } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";

const quien = vi.hoisted(() => ({ usuarioId: "" }));
vi.mock("./autenticar", () => ({ autenticar: async () => ({ token: "t", clientId: "c", scopes: [], extra: quien }) }));

import { atenderMcp } from "./servidor";

async function llamar(method: string, params: object) {
  const r = await atenderMcp(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const cuerpo = await r.text();
  return JSON.parse(/^data: (\{.*)$/m.exec(cuerpo)?.[1] ?? cuerpo);
}

it("guarda por MCP una nota a nombre de quien conectó Claude", async () => {
  quien.usuarioId = await crearUsuario();
  const { id: proyectoId, nombre } = await crearProyecto({ nombre: "Mobiliario escolar", estado: "en_formulacion" });

  const { result: lista } = await llamar("tools/list", {});
  const escriben = lista.tools.filter((t: { annotations: { readOnlyHint: boolean } }) => !t.annotations.readOnlyHint);
  expect(escriben.map((t: { name: string }) => t.name)).toEqual(["guardarNota"]);

  const nota = { proyecto: nombre, titulo: "Sedes focalizadas", contenido: "Son **306 sedes**." };
  const { result } = await llamar("tools/call", { name: "guardarNota", arguments: nota });
  expect(result.isError).toBeFalsy();
  expect(JSON.parse(result.content[0].text)).toMatchObject({ guardada: true, chat: "Claude: Sedes focalizadas" });

  const { result: otraVez } = await llamar("tools/call", { name: "guardarNota", arguments: nota });
  expect(otraVez.content[0].text).toContain("ya estaba guardada");

  const chats = await db.select().from(hilos).where(eq(hilos.proyectoId, proyectoId));
  expect(chats).toMatchObject([{ titulo: "Claude: Sedes focalizadas", creadoPor: quien.usuarioId }]);
  const mensajes = await db.select().from(mensajesFase).where(eq(mensajesFase.hiloId, chats[0].id));
  expect(mensajes.find((m) => m.de === "hugo")?.texto).toContain("306 sedes");
  expect(mensajes.find((m) => m.de === "equipo")?.autor).toBe(quien.usuarioId);
});
