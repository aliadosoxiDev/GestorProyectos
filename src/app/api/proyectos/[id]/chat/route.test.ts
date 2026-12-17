import { beforeEach, describe, expect, it, vi } from "vitest";
import { ExpedienteDemasiadoGrandeError } from "@/lib/ai/partes-documento";

const m = vi.hoisted(() => ({
  asegurarConversacion: vi.fn(),
  guardarMensaje: vi.fn(),
  listarMensajes: vi.fn(),
  obtenerContexto: vi.fn(),
  prepararExpediente: vi.fn(),
  responder: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "usuario-1" }) }));
vi.mock("@/lib/telemetria/langfuse", () => ({ flushTelemetria: async () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/features/chat/data/asegurar-conversacion", () => ({ asegurarConversacion: m.asegurarConversacion }));
vi.mock("@/features/chat/data/guardar-mensaje", () => ({ guardarMensaje: m.guardarMensaje }));
vi.mock("@/features/chat/data/listar-mensajes", () => ({ listarMensajes: m.listarMensajes }));
vi.mock("@/features/chat/data/obtener-contexto", () => ({ obtenerContexto: m.obtenerContexto }));
vi.mock("@/features/chat/server/responder", () => ({
  MAX_HISTORIAL: 20,
  ambitoProyecto: () => ({ tipo: "proyecto" }),
  prepararExpediente: m.prepararExpediente,
  responder: m.responder,
}));

const { POST } = await import("./route");

const PROYECTO_ID = "6a0c3d1e-2f4b-4c5d-8e9f-0a1b2c3d4e5f";
const CONVERSACION_ID = "2b1c1f0e-8a4d-4d7b-9a51-6f0e3c2d1a00";

function preguntar() {
  const req = new Request("http://localhost/api", {
    method: "POST",
    body: JSON.stringify({
      conversacionId: CONVERSACION_ID,
      mensaje: { id: "m1", role: "user", parts: [{ type: "text", text: "¿Cuál es el valor?" }] },
    }),
  });
  return POST(req, { params: Promise.resolve({ id: PROYECTO_ID }) } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.obtenerContexto.mockResolvedValue({ id: PROYECTO_ID, documentos: [] });
  m.asegurarConversacion.mockResolvedValue(true);
  m.prepararExpediente.mockResolvedValue({ mensaje: { role: "user", content: [] }, textos: [], sinTexto: [] });
  m.listarMensajes.mockResolvedValue([]);
  m.responder.mockResolvedValue({ respuesta: new Response("ok"), terminado: Promise.resolve() });
});

describe("POST /api/proyectos/[id]/chat", () => {
  it("responde y guarda la pregunta cuando el expediente se puede leer", async () => {
    const res = await preguntar();

    expect(res.status).toBe(200);
    expect(m.asegurarConversacion).toHaveBeenCalledOnce();
    expect(m.guardarMensaje).toHaveBeenCalledOnce();
  });

  it("con un expediente demasiado grande no crea la conversación ni guarda la pregunta", async () => {
    m.prepararExpediente.mockRejectedValue(new ExpedienteDemasiadoGrandeError("No cabe."));
    const res = await preguntar();

    expect(res.status).toBe(413);
    expect(m.asegurarConversacion).not.toHaveBeenCalled();
    expect(m.guardarMensaje).not.toHaveBeenCalled();
  });

  it("si no se puede descargar el expediente no crea la conversación ni guarda la pregunta", async () => {
    m.prepararExpediente.mockRejectedValue(new Error("Storage caído"));
    const res = await preguntar();

    expect(res.status).toBe(500);
    expect(m.asegurarConversacion).not.toHaveBeenCalled();
    expect(m.guardarMensaje).not.toHaveBeenCalled();
  });

  it("rechaza una conversación ajena sin guardar la pregunta", async () => {
    m.asegurarConversacion.mockResolvedValue(false);
    const res = await preguntar();

    expect(res.status).toBe(403);
    expect(m.guardarMensaje).not.toHaveBeenCalled();
  });
});
