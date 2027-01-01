import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { hilos, ideaciones, mensajesFase } from "@/db/schema";
import { crearProyecto, crearUsuario } from "@test/db/fixtures";
import { perfilBase } from "@test/fixtures/perfil-idea";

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
  for (const nombre of ["leerGuiaPresupuesto", "entregarPresupuesto", "corregirPresupuesto", "editarModeloMga"]) {
    const herramienta = lista.tools.find((t: { name: string }) => t.name === nombre);
    const longitud = JSON.stringify(herramienta.inputSchema).length;
    expect(longitud, nombre).toBeLessThan(6000);
  }
  const escriben = lista.tools.filter((t: { annotations: { readOnlyHint: boolean } }) => !t.annotations.readOnlyHint);
  expect(escriben.map((t: { name: string }) => t.name)).toEqual([
    "proponerAlcanceDesdeLibro", "proponerCambioAlcance", "revisarDrive",
    "generarDocumento", "editarDocumento", "generarExcel",
    "guardarNota", "entregarPresupuesto", "corregirPresupuesto", "editarModeloMga",
      "idear", "responderPreguntasIdea", "entregarIdea", "prepararCertificados", "entregarCertificado",
      "corregirRequisito", "editarCapitulo", "entregarRevision", "crearProyecto", "pedirAHugo",
  ]);
  const idempotentesQueEscriben = escriben.filter((t: { annotations: { idempotentHint: boolean } }) => t.annotations.idempotentHint);
  expect(idempotentesQueEscriben.map((t: { name: string }) => t.name)).toEqual([
    "revisarDrive", "generarDocumento", "editarDocumento", "generarExcel", "guardarNota",
      "entregarPresupuesto", "corregirPresupuesto", "editarModeloMga", "corregirRequisito", "editarCapitulo", "entregarRevision",
      "crearProyecto", "pedirAHugo",
  ]);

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

describe("leerIdea", () => {
  const leer = async (proyecto: string) => {
    const { result } = await llamar("tools/call", { name: "leerIdea", arguments: { proyecto } });
    expect(result.isError).toBeFalsy();
    return result.content[0].text as string;
  };

  it("sin idea propuesta lo dice y trae la ficha", async () => {
    const { nombre } = await crearProyecto({ nombre: "Proyecto sin idea", estado: "ideacion" });
    const texto = await leer(nombre);
    expect(texto).toContain("todavía no tiene una idea propuesta");
    expect(texto).toContain("=== FICHA DEL PROYECTO ===");
  });

  it("trae la última versión propuesta aunque se esté rehaciendo, y avisa de la aprobada", async () => {
    const { id: proyectoId, nombre } = await crearProyecto({ nombre: "Proyecto con versiones", estado: "ideacion" });
    const hace = (min: number) => new Date(Date.now() - min * 60_000);
    await db.insert(ideaciones).values([
      { proyectoId, estado: "aprobada", perfil: { ...perfilBase, nombre: "Versión aprobada", problema: "Problema viejo" }, createdAt: hace(30) },
      {
        proyectoId,
        estado: "esperando_revision",
        perfil: { ...perfilBase, problema: "Problema de ahora" },
        perfilValidado: { ...perfilBase, problema: "Problema que se validó" },
        validacion: { pasa: true, resumen: "Bien.", observaciones: [] },
        createdAt: hace(20),
      },
      { proyectoId, estado: "ideando", createdAt: hace(1) },
    ]);
    const texto = await leer(nombre);
    expect(texto).toContain("Problema de ahora");
    expect(texto).not.toContain("Problema viejo");
    expect(texto).toContain("en revisión, todavía sin aprobar");
    expect(texto).toContain("Lo de abajo es la versión anterior");
    expect(texto).toContain('versión anterior aprobada, "Versión aprobada"');
    expect(texto).toContain('antes decía "Problema que se validó"');
  });
});
