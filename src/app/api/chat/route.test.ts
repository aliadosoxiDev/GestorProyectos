import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  asegurarConversacion: vi.fn(),
  guardarMensaje: vi.fn(),
  listarMensajes: vi.fn(),
  obtenerCartera: vi.fn(),
  prepararCartera: vi.fn(),
  responder: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "usuario-1" }) }));
vi.mock("@/lib/telemetria/langfuse", () => ({ flushTelemetria: async () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/features/chat/data/asegurar-conversacion", () => ({ asegurarConversacion: m.asegurarConversacion }));
vi.mock("@/features/chat/data/guardar-mensaje", () => ({ guardarMensaje: m.guardarMensaje }));
vi.mock("@/features/chat/data/listar-mensajes", () => ({ listarMensajes: m.listarMensajes }));
vi.mock("@/features/chat/data/obtener-cartera", () => ({ obtenerCartera: m.obtenerCartera }));
vi.mock("@/features/chat/server/cartera", () => ({ prepararCartera: m.prepararCartera }));
vi.mock("@/features/referencia/server/indice", () => ({ obtenerIndice: async () => ({ documentos: [] }) }));
vi.mock("@/features/chat/server/responder", () => ({ MAX_HISTORIAL: 20, responder: m.responder }));

const { POST } = await import("./route");

const CONVERSACION_ID = "2b1c1f0e-8a4d-4d7b-9a51-6f0e3c2d1a00";

function preguntar(texto = "¿Qué proyectos esperan revisión?") {
  const req = new Request("http://localhost/api/chat", {
    method: "POST",
    body: JSON.stringify({
      conversacionId: CONVERSACION_ID,
      mensaje: { id: "m1", role: "user", parts: [{ type: "text", text: texto }] },
    }),
  });
  return POST(req);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.obtenerCartera.mockResolvedValue([]);
  m.prepararCartera.mockReturnValue({ role: "user", content: [] });
  m.asegurarConversacion.mockResolvedValue(true);
  m.listarMensajes.mockResolvedValue([]);
  m.responder.mockResolvedValue({ respuesta: new Response("ok"), terminado: Promise.resolve() });
});

describe("POST /api/chat", () => {
  it("crea la conversación sin proyecto y responde sobre la cartera", async () => {
    const res = await preguntar();

    expect(res.status).toBe(200);
    expect(m.asegurarConversacion).toHaveBeenCalledWith(expect.objectContaining({ proyectoId: null, usuarioId: "usuario-1" }));
    expect(m.guardarMensaje).toHaveBeenCalledOnce();
    expect(m.responder).toHaveBeenCalledWith(expect.objectContaining({ conversacionId: expect.any(String), contexto: expect.objectContaining({ role: "user" }) }));
  });

  it("si no se puede leer la cartera no crea la conversación ni guarda la pregunta", async () => {
    m.obtenerCartera.mockRejectedValue(new Error("Base caída"));
    const res = await preguntar();

    expect(res.status).toBe(500);
    expect(m.asegurarConversacion).not.toHaveBeenCalled();
    expect(m.guardarMensaje).not.toHaveBeenCalled();
  });

  it("rechaza una pregunta vacía", async () => {
    const res = await preguntar("   ");

    expect(res.status).toBe(400);
    expect(m.asegurarConversacion).not.toHaveBeenCalled();
  });

  it("rechaza una conversación ajena o de un proyecto sin guardar la pregunta", async () => {
    m.asegurarConversacion.mockResolvedValue(false);
    const res = await preguntar();

    expect(res.status).toBe(403);
    expect(m.guardarMensaje).not.toHaveBeenCalled();
  });
});
