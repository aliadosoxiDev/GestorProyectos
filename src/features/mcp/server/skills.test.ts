import { describe, expect, it, vi } from "vitest";

vi.mock("@/env", () => ({ env: { mcpClientes: [] } }));
vi.mock("@/db", () => ({ db: {} }));
vi.mock("./autenticar", () => ({ autenticar: async () => ({ token: "t", clientId: "c", scopes: [], extra: { usuarioId: "persona-1" } }) }));

const { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } = await import("@modelcontextprotocol/server");
const { herramientasMcp } = await import("./herramientas");
const { atenderMcp } = await import("./servidor");
const { archivosDeSkills, SKILLS } = await import("./skills");

async function llamar(method: string, params: Record<string, unknown> = {}, version = "2026-07-28") {
  const moderna = version === "2026-07-28";
  const r = await atenderMcp(
    new Request("https://app.aliados.test/api/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": version,
        ...(moderna && { "mcp-method": method }),
        ...(moderna && typeof params.uri === "string" && { "mcp-name": params.uri }),
      },
      body: JSON.stringify({
        jsonrpc: "2.0", id: 1, method,
        params: { ...params, ...(moderna && { _meta: { [PROTOCOL_VERSION_META_KEY]: version, [CLIENT_CAPABILITIES_META_KEY]: {} } }) },
      }),
    }),
  );
  const texto = await r.text();
  return JSON.parse(/^data: (\{.*)$/m.exec(texto)?.[1] ?? texto);
}

const uri = (nombre: string) => `skill://${nombre}/SKILL.md`;

describe("skills del conector", () => {
  it("se anuncian, se listan y se leen completas", async () => {
    const { result: descubierto } = await llamar("server/discover");
    expect(descubierto.capabilities.extensions).toHaveProperty("io.modelcontextprotocol/skills");
    expect(descubierto.capabilities).toHaveProperty("resources");

    const { result } = await llamar("skills/list");
    expect(result.skills.map((s: { uri: string }) => s.uri).sort()).toEqual(Object.keys(SKILLS).map(uri).sort());

    for (const nombre of Object.keys(SKILLS)) {
      const una = await llamar("skills/get", { uri: uri(nombre) });
      expect(una.result.skill.frontmatter).toMatchObject({ name: nombre, description: SKILLS[nombre].descripcion });
      const leida = await llamar("resources/read", { uri: uri(nombre) });
      expect(leida.result.contents[0].text).toBe(archivosDeSkills[`${nombre}/SKILL.md`]);
    }
  });

  it("no le quitan las herramientas a un cliente que no las conoce", async () => {
    const { result } = await llamar("tools/list", {}, "2025-06-18");
    expect(result.tools).toHaveLength(herramientasMcp().length);
  });

  it("nombran solo herramientas que existen y que están siempre", () => {
    const nombres = new Set(herramientasMcp().map((h) => h.nombre));
    for (const [nombre, { descripcion, cuerpo }] of Object.entries(SKILLS)) {
      const citadas = `${descripcion}\n${cuerpo}`.match(/(?<![\p{L}])[a-z]+[A-Z]\w+/gu) ?? [];
      expect(citadas.length, nombre).toBeGreaterThan(3);
      expect(citadas.filter((n) => !nombres.has(n)), nombre).toEqual([]);
    }
  });

  it("son cortas: el detalle va en las guías", () => {
    for (const [nombre, { descripcion, cuerpo }] of Object.entries(SKILLS)) {
      expect(descripcion.length, nombre).toBeLessThanOrEqual(500);
      expect(cuerpo.length, nombre).toBeLessThanOrEqual(4_000);
    }
  });
});
