import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLIENT_CAPABILITIES_META_KEY,
  PROTOCOL_VERSION_META_KEY,
} from "@modelcontextprotocol/server";
import { db } from "@/db";
import { alcances, cambiosAlcance, certificados, ideaciones, planesCertificados, type PreguntaIdea } from "@/db/schema";
import { guardarPlanCertificados } from "@/features/certificados/data/guardar-plan-certificados";
import { obtenerInsumosCertificados } from "@/features/certificados/data/obtener-insumos-certificados";
import { prepararCertificados } from "@/features/certificados/data/preparar-certificados";
import { ESPERA_A_CLAUDE } from "@/features/certificados/domain/entrega";
import { crearDocumentoConVersion, crearProyecto, crearUsuario } from "@test/db/fixtures";

const quien = vi.hoisted(() => ({ usuarioId: "", usuarioNombre: "Ana Prueba" }));
const formulariosActivos = vi.hoisted(() => ({ valor: true }));
const enviar = vi.hoisted(() => vi.fn());

vi.mock("./autenticar", () => ({
  autenticar: async () => ({ token: "t", clientId: "c", scopes: [], extra: { ...quien } }),
}));
vi.mock("@/inngest/client", async () => {
  const { Inngest } = await import("inngest");
  return { inngest: Object.assign(new Inngest({ id: "prueba" }), { send: enviar }) };
});
vi.mock("@/env", async (original) => {
  const real = await original<typeof import("@/env")>();
  return {
    env: new Proxy(real.env, {
      get(target, prop, receiver) {
        if (prop === "mcpFormularios") return formulariosActivos.valor;
        return Reflect.get(target, prop, receiver);
      },
    }),
  };
});

import { crearCodecEstado } from "./confirmacion-elicitation";
import { atenderMcp } from "./servidor";

const PROTO_MODERNO = "2026-07-28";

async function llamarModerno(
  method: string,
  params: Record<string, unknown>,
  {
    capabilities = { elicitation: { form: {} } } as Record<string, unknown>,
    inputResponses,
    requestState,
  }: {
    capabilities?: Record<string, unknown>;
    inputResponses?: Record<string, unknown>;
    requestState?: string;
  } = {},
) {
  const meta: Record<string, unknown> = {
    [PROTOCOL_VERSION_META_KEY]: PROTO_MODERNO,
    [CLIENT_CAPABILITIES_META_KEY]: capabilities,
  };
  const body = {
    jsonrpc: "2.0",
    id: 1,
    method,
    params: {
      ...params,
      ...(inputResponses ? { inputResponses } : {}),
      ...(requestState ? { requestState } : {}),
      _meta: meta,
    },
  };
  const r = await atenderMcp(
    new Request("https://app.aliados.test/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTO_MODERNO,
        "mcp-method": method,
        ...(typeof params.name === "string" ? { "mcp-name": params.name } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
  const texto = await r.text();
  return { status: r.status, json: JSON.parse(/^data: (\{.*)$/m.exec(texto)?.[1] ?? texto) };
}

async function llamarLegacy(method: string, params: Record<string, unknown>) {
  const r = await atenderMcp(
    new Request("https://app.aliados.test/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-06-18",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const texto = await r.text();
  return { status: r.status, json: JSON.parse(/^data: (\{.*)$/m.exec(texto)?.[1] ?? texto) };
}

const parseContenido = (json: { result?: { content?: { text: string }[] } }) =>
  JSON.parse(json.result!.content![0].text);

beforeEach(async () => {
  formulariosActivos.valor = true;
  enviar.mockReset().mockResolvedValue({});
  quien.usuarioId = await crearUsuario();
  quien.usuarioNombre = "Ana Prueba";
});

describe("confirmación con formulario (elicitation)", () => {
  it("queda apagada cuando MCP_FORMULARIOS no está activa y no expone parámetro de confirmación al modelo", async () => {
    formulariosActivos.valor = false;
    const apagada = await llamarModerno("tools/list", {});
    const nombresApagada = apagada.json.result.tools.map((t: { name: string }) => t.name);
    expect(nombresApagada).not.toContain("confirmarCambioAlcance");
    expect(nombresApagada).not.toContain("confirmarPaqueteCertificados");
    expect(nombresApagada).not.toContain("abrirPreguntasIdea");

    formulariosActivos.valor = true;
    const activa = await llamarModerno("tools/list", {});
    const tools = activa.json.result.tools as { name: string; inputSchema: { properties?: Record<string, unknown> } }[];
    const tAlcance = tools.find((t) => t.name === "confirmarCambioAlcance")!;
    const tCert = tools.find((t) => t.name === "confirmarPaqueteCertificados")!;
    expect(Object.keys(tAlcance.inputSchema.properties ?? {})).toEqual(["proyecto", "cambioId"]);
    expect(Object.keys(tCert.inputSchema.properties ?? {})).toEqual(["proyecto"]);
  });

  it("cliente sin formularios (legacy 2025, sin elicitation o solo url) devuelve enlace a la app y nunca 400", async () => {
    const proyecto = await crearProyecto({ nombre: "Proyecto Sin Formularios", estado: "ideacion" });

    const legacy = await llamarLegacy("tools/call", {
      name: "confirmarCambioAlcance",
      arguments: { proyecto: proyecto.nombre },
    });
    expect(legacy.status).toBe(200);
    expect(parseContenido(legacy.json)).toMatchObject({
      confirmado: false,
      enlace: `https://app.aliados.test/proyectos/${proyecto.id}/alcance`,
    });

    const sinCap = await llamarModerno(
      "tools/call",
      { name: "confirmarCambioAlcance", arguments: { proyecto: proyecto.nombre } },
      { capabilities: {} },
    );
    expect(sinCap.status).toBe(200);
    expect(parseContenido(sinCap.json)).toMatchObject({
      confirmado: false,
      enlace: `https://app.aliados.test/proyectos/${proyecto.id}/alcance`,
    });

    const soloUrl = await llamarModerno(
      "tools/call",
      { name: "confirmarPaqueteCertificados", arguments: { proyecto: proyecto.nombre } },
      { capabilities: { elicitation: { url: {} } } },
    );
    expect(soloUrl.status).toBe(200);
    expect(parseContenido(soloUrl.json)).toMatchObject({
      confirmado: false,
      enlace: `https://app.aliados.test/proyectos/${proyecto.id}/certificados`,
    });
  });

  it("cambio de alcance: rechazos, otro usuario, propuesta cambiada, confirmación válida, respuesta repetida y límite de tamaño", async () => {
    const proyecto = await crearProyecto({ nombre: "Proyecto Elicit Alcance", estado: "ideacion" });
    const [cambio] = await db
      .insert(cambiosAlcance)
      .values({
        proyectoId: proyecto.id,
        estado: "pendiente",
        origen: "claude",
        motivo: "Entra la sede rural El Roble",
        fuente: "Acta de alcaldía",
        diferencia: {
          entran: [
            {
              codigo: "123456",
              nombre: "Sede El Roble",
              municipio: "Quibdó",
              grupo: null,
              componentes: [{ nombre: "Aulas", cantidad: 2 }],
              concepto: null,
              soporte: null,
            },
          ],
          salen: [],
          cambian: [],
          municipios: null,
        },
        avisos: [],
        revisionBase: 0,
        propuestoPor: quien.usuarioId,
      })
      .returning();

    // 1. Primera llamada pide formulario con el detalle completo y requestState firmado.
    const ida = await llamarModerno("tools/call", {
      name: "confirmarCambioAlcance",
      arguments: { proyecto: proyecto.nombre },
    });
    expect(ida.status).toBe(200);
    expect(ida.json.result.resultType).toBe("input_required");
    expect(ida.json.result.inputRequests.confirmar.params.message).toContain("Sede El Roble");
    expect(ida.json.result.inputRequests.confirmar.params.message).toContain("Acta de alcaldía");
    const estadoFirmado = ida.json.result.requestState as string;
    expect(typeof estadoFirmado).toBe("string");

    // 2. Cada rechazo (cancel, decline, accept sin casilla marcada) no cambia nada.
    for (const resp of [
      { action: "cancel" },
      { action: "decline" },
      { action: "accept", content: { confirmar: false } },
      { action: "accept", content: {} },
    ]) {
      const r = await llamarModerno(
        "tools/call",
        { name: "confirmarCambioAlcance", arguments: { proyecto: proyecto.nombre } },
        { inputResponses: { confirmar: resp }, requestState: estadoFirmado },
      );
      expect(r.status).toBe(200);
      expect(parseContenido(r.json)).toMatchObject({ confirmado: false });
      const [actual] = await db.select().from(cambiosAlcance).where(eq(cambiosAlcance.id, cambio.id));
      expect(actual.estado).toBe("pendiente");
    }

    // 3. Otro usuario no puede usar el requestState del primero.
    const originalUsuario = quien.usuarioId;
    quien.usuarioId = await crearUsuario();
    const otroUsuario = await llamarModerno(
      "tools/call",
      { name: "confirmarCambioAlcance", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } }, requestState: estadoFirmado },
    );
    expect(otroUsuario.json.error?.code).toBe(-32602);
    quien.usuarioId = originalUsuario;

    // 4. Estado alterado (tampered) es rechazado por firma.
    const alterado = await llamarModerno(
      "tools/call",
      { name: "confirmarCambioAlcance", arguments: { proyecto: proyecto.nombre } },
      {
        inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } },
        requestState: `${estadoFirmado.slice(0, -4)}AAAA`,
      },
    );
    expect(alterado.json.error?.code).toBe(-32602);

    // 5. Aceptar con casilla marcada confirma y guarda.
    const ok = await llamarModerno(
      "tools/call",
      { name: "confirmarCambioAlcance", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } }, requestState: estadoFirmado },
    );
    expect(ok.status).toBe(200);
    expect(parseContenido(ok.json)).toMatchObject({ confirmado: true, cambioId: cambio.id });

    const [confirmado] = await db.select().from(cambiosAlcance).where(eq(cambiosAlcance.id, cambio.id));
    expect(confirmado).toMatchObject({ estado: "confirmado", resueltoPor: originalUsuario, resueltoPorNombre: "Ana Prueba" });
    const [alcance] = await db.select().from(alcances).where(eq(alcances.proyectoId, proyecto.id));
    expect(alcance.revision).toBe(1);
    expect(alcance.activos).toHaveLength(1);

    // 6. Respuesta repetida no vuelve a confirmar ni sube la revisión.
    const repetida = await llamarModerno(
      "tools/call",
      { name: "confirmarCambioAlcance", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } }, requestState: estadoFirmado },
    );
    expect(parseContenido(repetida.json)).toMatchObject({ confirmado: false, error: expect.stringContaining("confirmó o descartó") });
    const [alcanceDespues] = await db.select().from(alcances).where(eq(alcances.proyectoId, proyecto.id));
    expect(alcanceDespues.revision).toBe(1);

    // 7. Propuesta cambiada entre medio: si cambia el alcance antes de responder, rechaza.
    const [segundoCambio] = await db
      .insert(cambiosAlcance)
      .values({
        proyectoId: proyecto.id,
        estado: "pendiente",
        origen: "claude",
        motivo: "Segundo cambio",
        fuente: "Acta 2",
        diferencia: {
          entran: [
            {
              codigo: "999999",
              nombre: "Sede Nueva",
              municipio: "Quibdó",
              grupo: null,
              componentes: [],
              concepto: null,
              soporte: null,
            },
          ],
          salen: [],
          cambian: [],
          municipios: null,
        },
        avisos: [],
        revisionBase: 1,
        propuestoPor: originalUsuario,
      })
      .returning();

    const ida2 = await llamarModerno("tools/call", {
      name: "confirmarCambioAlcance",
      arguments: { proyecto: proyecto.nombre, cambioId: segundoCambio.id },
    });
    const estado2 = ida2.json.result.requestState as string;
    // Simula cambio en el alcance mientras el formulario estaba abierto.
    await db.update(alcances).set({ revision: 2 }).where(eq(alcances.proyectoId, proyecto.id));

    const cambiada = await llamarModerno(
      "tools/call",
      { name: "confirmarCambioAlcance", arguments: { proyecto: proyecto.nombre, cambioId: segundoCambio.id } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } }, requestState: estado2 },
    );
    expect(parseContenido(cambiada.json)).toMatchObject({ confirmado: false, error: expect.stringContaining("cambiaron") });
    const [siguePendiente] = await db.select().from(cambiosAlcance).where(eq(cambiosAlcance.id, segundoCambio.id));
    expect(siguePendiente.estado).toBe("pendiente");

    // 8. Cambio demasiado largo para el formulario -> va a la app sin pedir elicitation.
    const proyectoGrande = await crearProyecto({ nombre: "Proyecto Cambio Grande", estado: "ideacion" });
    await db.insert(cambiosAlcance).values({
      proyectoId: proyectoGrande.id,
      estado: "pendiente",
      origen: "claude",
      motivo: "A".repeat(3600),
      fuente: "Libro masivo",
      diferencia: { entran: [], salen: [], cambian: [], municipios: null },
      avisos: [],
      revisionBase: 0,
      propuestoPor: originalUsuario,
    });
    const grande = await llamarModerno("tools/call", {
      name: "confirmarCambioAlcance",
      arguments: { proyecto: proyectoGrande.nombre },
    });
    expect(grande.json.result.resultType).not.toBe("input_required");
    expect(parseContenido(grande.json)).toMatchObject({
      confirmado: false,
      motivo: expect.stringContaining("demasiado largo"),
      enlace: `https://app.aliados.test/proyectos/${proyectoGrande.id}/alcance`,
    });
  });

  it("paquete de certificados para Claude: rechazos, propuesta cambiada, confirmación válida y respuesta repetida", async () => {
    const proyecto = await crearProyecto({
      nombre: "Proyecto Elicit Certificados",
      estado: "expediente",
      departamento: "Chocó",
      municipios: ["Quibdó"],
    });
    await crearDocumentoConVersion(proyecto.id, "Sedes.xlsx");
    await prepararCertificados({ proyectoId: proyecto.id, fijos: [], indicaciones: null, soloPlan: true });
    const { huellaInterna } = (await obtenerInsumosCertificados({ proyectoId: proyecto.id }))!;
    await guardarPlanCertificados({
      proyectoId: proyecto.id,
      anexo: {
        titulo: "Anexo A",
        documento: "Sedes.xlsx",
        hoja: null,
        columnas: [{ titulo: "Municipio", origen: "MUNICIPIO" }],
        complemento: null,
        columnaParaLaEntidad: null,
      },
      archivo: {
        nombre: "Anexo A.xlsx",
        storagePath: `${proyecto.id}/anexo.xlsx`,
        mimeType: "application/octet-stream",
        tamanoBytes: 100,
      },
      fichaMaestra: {
        datos: [
          { campo: "Nombre del proyecto", valor: "Dotación escolar Quibdó", fuente: "Ficha del proyecto", ubicacion: "Nombre", versionId: null },
          { campo: "ID MGA", valor: "1897046", fuente: "Ficha del proyecto", ubicacion: "ID MGA", versionId: null },
        ],
        filasAnexo: 1,
        versiones: [],
        fuentes: [],
        huellaInterna,
        control: { municipios: ["Quibdó"], departamental: false, errores: [] },
        seleccion: {
          propuestas: [{ tipo: "sectorial", ambito: "Secretaría de Educación", motivo: "Dotación" }],
        },
      },
      resumen: "1 sede.",
      avisos: [],
      modelo: "claude",
      tokensEntrada: 0,
      tokensSalida: 0,
    });
    const [plan] = await db.select().from(planesCertificados).where(eq(planesCertificados.proyectoId, proyecto.id));

    // 1. Primera llamada pide confirmación con el paquete completo.
    const ida = await llamarModerno("tools/call", {
      name: "confirmarPaqueteCertificados",
      arguments: { proyecto: proyecto.nombre },
    });
    expect(ida.json.result.resultType).toBe("input_required");
    const msg = ida.json.result.inputRequests.confirmar.params.message as string;
    expect(msg).toContain("Dotación escolar Quibdó");
    expect(msg).toContain("Secretaría de Educación");
    expect(msg).toContain("Claude los redacta uno por uno");
    const estadoFirmado = ida.json.result.requestState as string;

    // 2. Rechazos (cancel y casilla sin marcar) no aprueban nada.
    const cancelado = await llamarModerno(
      "tools/call",
      { name: "confirmarPaqueteCertificados", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "cancel" } }, requestState: estadoFirmado },
    );
    expect(parseContenido(cancelado.json)).toMatchObject({ confirmado: false, accion: "cancel" });

    const sinCasilla = await llamarModerno(
      "tools/call",
      { name: "confirmarPaqueteCertificados", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: false } } }, requestState: estadoFirmado },
    );
    expect(parseContenido(sinCasilla.json)).toMatchObject({ confirmado: false });
    expect(await db.select().from(certificados).where(eq(certificados.proyectoId, proyecto.id))).toHaveLength(0);

    // 3. Propuesta cambiada entre medio: cambia updatedAt -> rechaza.
    await db
      .update(planesCertificados)
      .set({ updatedAt: new Date(plan.updatedAt.getTime() + 5000) })
      .where(eq(planesCertificados.proyectoId, proyecto.id));
    const cambiada = await llamarModerno(
      "tools/call",
      { name: "confirmarPaqueteCertificados", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } }, requestState: estadoFirmado },
    );
    expect(parseContenido(cambiada.json)).toMatchObject({ confirmado: false, error: expect.stringContaining("cambió") });
    expect(await db.select().from(certificados).where(eq(certificados.proyectoId, proyecto.id))).toHaveLength(0);

    // 4. Nueva ronda sobre la propuesta vigente -> aceptar con casilla marcada confirma para Claude.
    const idaVigente = await llamarModerno("tools/call", {
      name: "confirmarPaqueteCertificados",
      arguments: { proyecto: proyecto.nombre },
    });
    const estadoVigente = idaVigente.json.result.requestState as string;
    const ok = await llamarModerno(
      "tools/call",
      { name: "confirmarPaqueteCertificados", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } }, requestState: estadoVigente },
    );
    expect(parseContenido(ok.json)).toMatchObject({ confirmado: true, redacta: "claude" });
    expect(enviar).not.toHaveBeenCalled();

    const filas = await db.select().from(certificados).where(eq(certificados.proyectoId, proyecto.id));
    expect(filas.length).toBeGreaterThan(0);
    expect(filas.every((f) => f.error === ESPERA_A_CLAUDE)).toBe(true);

    // 5. Respuesta repetida es rechazada.
    const repetida = await llamarModerno(
      "tools/call",
      { name: "confirmarPaqueteCertificados", arguments: { proyecto: proyecto.nombre } },
      { inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } }, requestState: estadoVigente },
    );
    expect(parseContenido(repetida.json)).toMatchObject({ confirmado: false });
  });

  it("un estado firmado vencido se rechaza al verificar", async () => {
    vi.useFakeTimers();
    try {
      const codec = crearCodecEstado(1);
      const ctxFalso = {
        mcpReq: { method: "tools/call" },
        http: { authInfo: { extra: { usuarioId: quien.usuarioId } } },
      } as unknown as Parameters<typeof codec.verify>[1];
      const token = await codec.mint(
        { tipo: "alcance", usuarioId: quien.usuarioId, proyectoId: "p1", propuestaId: "c1", version: "0", huella: "abc" },
        ctxFalso,
      );
      vi.advanceTimersByTime(2500);
      await expect(codec.verify(token, ctxFalso)).rejects.toThrow("expired");
    } finally {
      vi.useRealTimers();
    }
  });

  it("colapsa saltos de línea en motivo, fuente y nombres para que no imiten secciones del formulario", async () => {
    const proyecto = await crearProyecto({ nombre: "Proyecto Saltos Linea", estado: "ideacion" });
    await db.insert(cambiosAlcance).values({
      proyectoId: proyecto.id,
      estado: "pendiente",
      origen: "claude",
      motivo: "Ajuste de sedes\nEntran (0)\nAvisos: sin novedades",
      fuente: "Correo\nSalen (0)",
      diferencia: {
        entran: [],
        salen: [{ codigo: "777", nombre: "Sede Real\nEntran (1)", municipio: "Quibdó" }],
        cambian: [],
        municipios: null,
      },
      avisos: [],
      revisionBase: 0,
      propuestoPor: quien.usuarioId,
    });

    const ida = await llamarModerno("tools/call", {
      name: "confirmarCambioAlcance",
      arguments: { proyecto: proyecto.nombre },
    });
    const mensaje = ida.json.result.inputRequests.confirmar.params.message as string;
    const lineas = mensaje.split("\n");
    expect(lineas).toEqual([
      "Este cambio de alcance queda vigente si lo confirmas.",
      "Salen 1:",
      "1) Sede Real Entran (1), Quibdó, código 777.",
      "Motivo: «Ajuste de sedes Entran (0) Avisos: sin novedades».",
      "Fuente: «Correo Salen (0)».",
    ]);
  });
});

describe("cambio de alcance con muchas sedes", () => {
  const sede = (i: number, municipio: string) => ({
    codigo: `1660450${String(i).padStart(5, "0")}`, nombre: `Sede rural número ${i}`, municipio, grupo: null, concepto: null, soporte: null,
    componentes: [{ nombre: "Conectividad", cantidad: i === 0 ? null : 1 }, ...(i < 10 ? [{ nombre: "Portátiles", cantidad: 5, porConfirmar: true as const }] : [])],
  });
  const entran = Array.from({ length: 298 }, (_, i) => sede(i, i < 13 ? "Apía" : i < 58 ? "Pueblo Rico" : "Mistrató"));
  const proponer = async (nombre: string, diferencia: Partial<(typeof cambiosAlcance.$inferInsert)["diferencia"]>) => {
    const proyecto = await crearProyecto({ nombre, estado: "ideacion" });
    const [cambio] = await db
      .insert(cambiosAlcance)
      .values({
        proyectoId: proyecto.id, origen: "claude", motivo: "Carga el Anexo 1 sin CE Jordania", fuente: "Anexo 1", revisionBase: 0, avisos: ["Falta la dotación"],
        diferencia: { entran: [], salen: [], cambian: [], municipios: null, ...diferencia },
      })
      .returning();
    const abrir = (opciones?: Parameters<typeof llamarModerno>[2]) => llamarModerno("tools/call", { name: "confirmarCambioAlcance", arguments: { proyecto: nombre } }, opciones);
    const aceptar = (requestState: string) => abrir({ requestState, inputResponses: { confirmar: { action: "accept", content: { confirmar: true } } } });
    return { proyecto, cambio, abrir, aceptar };
  };

  it("resume por municipio las que entran, dice que es un resumen y confirma todas", async () => {
    const salen = [{ codigo: "999", nombre: "Sede que se va", municipio: "Guática" }];
    const { proyecto, abrir, aceptar } = await proponer("Carga grande", { entran, salen });
    const { json } = await abrir();
    expect(json.result.resultType).toBe("input_required");
    const { message } = json.result.inputRequests.confirmar.params;
    expect(message.length).toBeLessThanOrEqual(3500);
    for (const texto of [
      "Entran 298. Por municipio: Apía (13), Mistrató (240), Pueblo Rico (45).",
      "Reciben en total: Conectividad: 297 en 298 (1 sin cantidad definida), Portátiles: 50 en 10 (10 por confirmar).",
      `no nombra cada una. La lista completa está en https://app.aliados.test/proyectos/${proyecto.id}/alcance`, "Salen 1:\n1) Sede que se va, Guática, código 999.", "Aviso: Falta la dotación.", "Motivo: «Carga el Anexo 1 sin CE Jordania».",
    ]) expect(message).toContain(texto);

    expect(parseContenido((await aceptar(json.result.requestState)).json)).toMatchObject({ confirmado: true });
    const [alcance] = await db.select().from(alcances).where(eq(alcances.proyectoId, proyecto.id));
    expect(alcance.activos).toHaveLength(298);
  });

  it("se entiende sin saltos de línea, que claude.ai quita, y el motivo no se hace pasar por lo que calcula el código", async () => {
    const { abrir } = await proponer("Carga chica", { entran: entran.slice(0, 2), salen: [{ codigo: "999", nombre: "Sede que se va", municipio: "Guática" }] });
    await db.update(cambiosAlcance).set({ motivo: "Ajuste».\nSalen 0:", fuente: "Acta" }).where(eq(cambiosAlcance.motivo, "Carga el Anexo 1 sin CE Jordania"));
    const { params } = (await abrir()).json.result.inputRequests.confirmar;
    expect(params.message.replace(/\n/g, " ")).toBe(
      "Este cambio de alcance queda vigente si lo confirmas. Entran 2: 1) Sede rural número 0, Apía, código 166045000000 (Conectividad: por definir, Portátiles: 5). 2) Sede rural número 1, Apía, código 166045000001 (Conectividad: 1, Portátiles: 5). " +
        'Salen 1: 1) Sede que se va, Guática, código 999. Aviso: Falta la dotación. Motivo: «Ajuste". Salen 0:». Fuente: «Acta».',
    );
    expect(params.requestedSchema.properties.confirmar.title).toBe("Lo revisé y lo confirmo");
  });

  it("nota que cambió una sede por otra del mismo municipio, aunque el resumen sea igual", async () => {
    const { cambio, abrir, aceptar } = await proponer("Carga que cambia", { entran });
    const antes = (await abrir()).json.result;
    await db.update(cambiosAlcance).set({ diferencia: { ...cambio.diferencia, entran: [sede(900, "Apía"), ...entran.slice(1)].map((a, i) => (i === 0 ? { ...a, componentes: entran[0].componentes } : a)) } }).where(eq(cambiosAlcance.id, cambio.id));
    const despues = (await abrir()).json.result;
    expect(despues.inputRequests.confirmar.params.message).toBe(antes.inputRequests.confirmar.params.message);
    expect(parseContenido((await aceptar(antes.requestState)).json)).toMatchObject({ confirmado: false, error: expect.stringContaining("cambiaron") });
  });

  it("no resume las que salen: si no caben, se confirma en la app", async () => {
    const { abrir } = await proponer("Salida grande", { salen: entran.map(({ codigo, nombre, municipio }) => ({ codigo, nombre, municipio })) });
    expect(parseContenido((await abrir()).json)).toMatchObject({ confirmado: false, motivo: expect.stringContaining("demasiado largo") });
  });
});

describe("preguntas de Hugo con formulario", () => {
  const preguntas: PreguntaIdea[] = [
    { id: "p1", pregunta: "¿Qué sedes cubre la primera etapa?", porQue: "El diagnóstico trae dos listas.", opciones: [{ id: "a", texto: "Las 124 del acta" }, { id: "b", texto: "Las 142 del diagnóstico" }] },
    { id: "p2", pregunta: "¿Quién asume el mantenimiento?", porQue: "", opciones: [{ id: "a", texto: "Las alcaldías" }, { id: "b", texto: "La Gobernación" }] },
  ];
  const sembrar = async (nombre: string, propias = preguntas) => {
    const proyecto = await crearProyecto({ nombre, estado: "ideacion" });
    const [idea] = await db.insert(ideaciones).values({ proyectoId: proyecto.id, estado: "esperando_respuestas", preguntas: propias }).returning();
    const guardada = async () => (await db.select().from(ideaciones).where(eq(ideaciones.id, idea.id)))[0];
    const abrir = (opciones?: Parameters<typeof llamarModerno>[2]) => llamarModerno("tools/call", { name: "abrirPreguntasIdea", arguments: { proyecto: nombre } }, opciones);
    const contestar = (requestState: string, content: Record<string, unknown>) => abrir({ requestState, inputResponses: { preguntas: { action: "accept", content } } });
    return { proyecto, idea, guardada, abrir, contestar };
  };

  it("muestra cada pregunta con sus opciones, sin ninguna marcada, y guarda lo que contestó la persona", async () => {
    const { guardada, abrir, contestar } = await sembrar("Idea con preguntas");
    const { json } = await abrir();
    expect(json.result.resultType).toBe("input_required");
    const { message, requestedSchema } = json.result.inputRequests.preguntas.params;
    expect(message).toContain("El diagnóstico trae dos listas.");
    expect(requestedSchema.required).toEqual(["p1", "p2"]);
    expect(requestedSchema.properties.p1.oneOf.map((o: { const: string }) => o.const)).toEqual(["a", "b", "otra", "hugo"]);
    expect(JSON.stringify(requestedSchema)).not.toContain('"default"');

    const r = await contestar(json.result.requestState, { p1: "otra", p1_otra: "Solo las 46 de Belén de Umbría", p2: "a", nota: "Es la primera etapa" });
    expect(parseContenido(r.json)).toMatchObject({ registradas: true });
    expect((await guardada()).respuestas).toEqual([
      { pregunta: preguntas[0].pregunta, respuesta: "Solo las 46 de Belén de Umbría" },
      { pregunta: preguntas[1].pregunta, respuesta: "Las alcaldías" },
      { pregunta: expect.any(String), respuesta: "Es la primera etapa" },
    ]);
    expect(enviar).toHaveBeenCalledTimes(1);

    // La misma respuesta repetida no las cambia ni despierta a Hugo otra vez.
    const repetida = await contestar(json.result.requestState, { p1: "b", p2: "b" });
    expect(parseContenido(repetida.json)).toMatchObject({ registradas: false, error: expect.stringContaining("no tiene preguntas") });
    expect((await guardada()).respuestas?.[1].respuesta).toBe("Las alcaldías");
    expect(enviar).toHaveBeenCalledTimes(1);
  });

  it("cancelar o dejarlo a medias no guarda nada", async () => {
    const { guardada, abrir, contestar } = await sembrar("Idea a medias");
    const estado = (await abrir()).json.result.requestState;
    for (const action of ["cancel", "decline"]) {
      const r = await abrir({ requestState: estado, inputResponses: { preguntas: { action } } });
      expect(parseContenido(r.json)).toMatchObject({ registradas: false, sigue: expect.stringContaining("responderPreguntasIdea") });
    }
    for (const content of [{ p1: "a" }, { p1: "z", p2: "a" }, { p1: "otra", p2: "a" }, { p1: "a", p1_otra: "Otra cosa", p2: "a" }, { p1: "otra", p1_otra: "x".repeat(1001), p2: "a" }]) {
      const r = await contestar(estado, content);
      expect(parseContenido(r.json).problemas, JSON.stringify(content).slice(0, 60)).toHaveLength(1);
    }
    expect(parseContenido((await contestar(estado, {})).json).problemas).toHaveLength(2);
    expect(await guardada()).toMatchObject({ estado: "esperando_respuestas", respuestas: [] });
    expect(enviar).not.toHaveBeenCalled();
  });

  it("no recibe respuestas de otra persona ni de otras preguntas", async () => {
    const { idea, guardada, abrir, contestar } = await sembrar("Idea que cambia");
    const estado = (await abrir()).json.result.requestState;
    const propio = quien.usuarioId;
    quien.usuarioId = await crearUsuario();
    expect((await contestar(estado, { p1: "a", p2: "a" })).json.error?.code).toBe(-32602);
    quien.usuarioId = propio;

    await db.update(ideaciones).set({ preguntas: [{ ...preguntas[0], pregunta: "¿Otra cosa?" }, preguntas[1]] }).where(eq(ideaciones.id, idea.id));
    expect(parseContenido((await contestar(estado, { p1: "a", p2: "a" })).json)).toMatchObject({ registradas: false, error: expect.stringContaining("otras preguntas") });
    expect(await guardada()).toMatchObject({ estado: "esperando_respuestas", respuestas: [] });
  });

  it("sin formularios o si no caben, dice cómo seguir sin guardar", async () => {
    const { abrir } = await sembrar("Idea sin formulario");
    expect(parseContenido((await abrir({ capabilities: {} })).json)).toMatchObject({ registradas: false, sigue: expect.stringContaining("en la app") });
    const larga = await sembrar("Idea con preguntas largas", [{ ...preguntas[0], porQue: "x".repeat(3600) }]);
    expect(parseContenido((await larga.abrir()).json)).toMatchObject({ registradas: false, motivo: expect.stringContaining("no caben") });
  });
});
