import { afterEach, describe, expect, it, vi } from "vitest";
// El módulo lee SEARXNG_URL al crear las herramientas: lo probado aquí no la necesita.
vi.mock("@/env", () => ({ env: {} }));

import { buscarEnSearxng, esIpPrivada, textoDePagina, urlPublica } from "./busqueda-local";

describe("esIpPrivada", () => {
  it.each(["127.0.0.1", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.2.16", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:192.168.1.1"])(
    "%s es privada",
    (ip) => expect(esIpPrivada(ip)).toBe(true),
  );
  // Así las deja `new URL`: la IPv4 dentro de la IPv6 queda en hexadecimal.
  it.each(["[::ffff:7f00:1]", "::ffff:a9fe:a9fe", "0:0:0:0:0:ffff:c0a8:0101", "::7f00:1", "64:ff9b::7f00:1", "FE80::1", "ff02::1", "198.18.0.1"])(
    "%s es privada aunque cambie la escritura",
    (ip) => expect(esIpPrivada(ip)).toBe(true),
  );
  it.each(["8.8.8.8", "172.32.0.1", "190.24.1.1", "2800:3f0:4005::200e", "::ffff:808:808"])("%s es pública", (ip) => expect(esIpPrivada(ip)).toBe(false));
});

describe("urlPublica", () => {
  it.each(["http://localhost:3000", "http://127.0.0.1:56321/rest", "http://192.168.2.16:8000/v1", "http://[::1]/", "http://[::ffff:127.0.0.1]:54321/", "http://[::ffff:169.254.169.254]/", "http://2130706433/", "file:///etc/passwd", "ftp://ejemplo.gov.co", "http://api.local/", "no es url", "https://usuario:clave@dnp.gov.co"])(
    "rechaza %s",
    async (url) => expect(await urlPublica(url)).toBeNull(),
  );
  it("acepta una IP pública sin resolver nombres", async () => {
    expect((await urlPublica("https://8.8.8.8/x"))?.href).toBe("https://8.8.8.8/x");
  });
});

describe("textoDePagina", () => {
  it("saca el título y el texto sin scripts, menú ni pie", () => {
    const html = `<!doctype html><html><head><title> Mocoa :: TerriData </title><style>p{}</style></head>
      <BODY><nav><a>Inicio</a></nav><script>alert(1)</script>
      <H1>Poblaci&oacute;n</H1><p>Mocoa tiene 45.000 habitantes&nbsp;&#40;DANE&#41;.</p>
      <table><tr><th>A&ntilde;o</th><th>Cobertura</th></tr><tr><td>2025</td><td>82%</td></tr></table>
      <footer>Contacto</footer></BODY></html>`;
    const { titulo, texto } = textoDePagina(html);
    expect(titulo).toBe("Mocoa :: TerriData");
    expect(texto).toContain("# Población");
    expect(texto).toContain("Mocoa tiene 45.000 habitantes (DANE).");
    expect(texto).toContain("| Año | Cobertura |");
    expect(texto).toContain("| 2025 | 82% |");
    expect(texto).not.toMatch(/alert|Inicio|Contacto/);
  });
});

describe("buscarEnSearxng", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("pide JSON en español de Colombia y recorta a 8 resultados", async () => {
    const fetchFalso = vi.fn(async () =>
      Response.json({
        results: Array.from({ length: 12 }, (_, i) => ({ url: `https://ejemplo.gov.co/${i}`, title: `R${i}`, content: "x".repeat(600) })),
      }),
    );
    vi.stubGlobal("fetch", fetchFalso);
    const resultados = await buscarEnSearxng("calamidad Mocoa", "http://localhost:8890");
    const url = new URL(String((fetchFalso.mock.calls[0] as unknown[])[0]));
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("format")).toBe("json");
    expect(url.searchParams.get("language")).toBe("es-CO");
    expect(resultados).toHaveLength(8);
    expect(resultados[0]).toEqual({ titulo: "R0", url: "https://ejemplo.gov.co/0", extracto: "x".repeat(400), fecha: null });
  });

  it("falla con el código HTTP si SearXNG no responde bien", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));
    await expect(buscarEnSearxng("x", "http://localhost:8890")).rejects.toThrow("HTTP 403");
  });
});
