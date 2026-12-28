import { beforeEach, describe, expect, it, vi } from "vitest";

const getClaims = vi.fn();
const getUser = vi.fn();
const accesoDeCorreo = vi.fn();
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getClaims, getUser } }) }));
vi.mock("@/env", () => ({
  env: { NEXT_PUBLIC_SUPABASE_URL: "https://ref.supabase.co", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "publica", mcpClientes: ["cliente-claude"] },
}));
vi.mock("@/lib/auth", () => ({ accesoDeCorreo }));

const { autenticar, metadatosDelRecurso } = await import("./autenticar");

const enUnaHora = () => Math.floor(Date.now() / 1000) + 3600;
const claims = (datos: object = {}) => ({ data: { claims: { sub: "persona-1", exp: enUnaHora(), client_id: "cliente-claude", ...datos } }, error: null });
const llamada = (token?: string) =>
  new Request("https://app.ejemplo.co/api/mcp", { method: "POST", headers: token ? { Authorization: `Bearer ${token}` } : {} });

beforeEach(() => {
  getClaims.mockReset().mockResolvedValue(claims());
  getUser.mockReset().mockResolvedValue({ data: { user: { id: "persona-1", email: "persona@ejemplo.co" } }, error: null });
  accesoDeCorreo.mockReset().mockResolvedValue({ autorizado: true, admin: false });
});

async function rechazo(token?: string) {
  const r = await autenticar(llamada(token));
  if (!(r instanceof Response)) throw new Error("Se esperaba un rechazo");
  return r;
}

describe("autenticar", () => {
  it("deja pasar el token de un cliente autorizado", async () => {
    expect(await autenticar(llamada("t"))).toMatchObject({ clientId: "cliente-claude", extra: { usuarioId: "persona-1" } });
  });

  it("sin token responde 401 y dice dónde está el descubrimiento", async () => {
    const r = await rechazo();
    expect(r.status).toBe(401);
    expect(r.headers.get("WWW-Authenticate")).toContain("https://app.ejemplo.co/.well-known/oauth-protected-resource/api/mcp");
    expect(getClaims).not.toHaveBeenCalled();
  });

  it("rechaza la sesión normal de la app, que no trae cliente", async () => {
    getClaims.mockResolvedValue(claims({ client_id: undefined }));
    expect((await rechazo("t")).status).toBe(401);
  });

  it("rechaza un cliente que no está en la lista", async () => {
    getClaims.mockResolvedValue(claims({ client_id: "otro" }));
    expect((await rechazo("t")).status).toBe(401);
  });

  it("rechaza un token con firma inválida, aunque la librería lance", async () => {
    getClaims.mockRejectedValue(new Error("firma"));
    expect((await rechazo("t")).status).toBe(401);
  });

  it("rechaza una conexión revocada aunque el token no haya expirado", async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: new Error("session_not_found") });
    expect((await rechazo("t")).status).toBe(401);
  });

  it("rechaza una cuenta sin acceso", async () => {
    accesoDeCorreo.mockResolvedValue({ autorizado: false, admin: false });
    expect((await rechazo("t")).status).toBe(401);
  });
});

describe("metadatosDelRecurso", () => {
  it("publica la misma dirección que se escribe en Claude", () => {
    const m = metadatosDelRecurso(new Request("https://app.ejemplo.co/api/mcp/recurso"));
    expect(m.resource).toBe("https://app.ejemplo.co/api/mcp");
    expect(m.authorization_servers).toEqual(["https://ref.supabase.co/auth/v1"]);
  });
});
