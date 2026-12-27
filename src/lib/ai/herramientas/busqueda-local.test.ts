import { afterEach, describe, expect, it, vi } from "vitest";
// El módulo lee TAVILY_API_KEY y SEARXNG_URL al crear las herramientas: lo probado aquí no la necesita.
vi.mock("@/env", () => ({ env: {} }));

import { buscarEnSearxng, buscarEnTavily, esIpPrivada, separarOperadores, textoDePagina, urlPublica } from "./busqueda-local";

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
        results: Array.from({ length: 12 }, (_, i) => ({ url: `https://ejemplo.gov.co/${i}`, title: `R${i}`, content: "x".repeat(1500) })),
      }),
    );
    vi.stubGlobal("fetch", fetchFalso);
    const resultados = await buscarEnSearxng("calamidad Mocoa", "http://localhost:8890");
    const url = new URL(String((fetchFalso.mock.calls[0] as unknown[])[0]));
    expect(url.pathname).toBe("/search");
    expect(url.searchParams.get("format")).toBe("json");
    expect(url.searchParams.get("language")).toBe("es-CO");
    expect(resultados).toHaveLength(8);
    expect(resultados[0]).toEqual({ titulo: "R0", url: "https://ejemplo.gov.co/0", extracto: "x".repeat(1200), fecha: null });
  });

  it("falla con el código HTTP si SearXNG no responde bien", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));
    await expect(buscarEnSearxng("x", "http://localhost:8890")).rejects.toThrow("HTTP 403");
  });

  it("falla si no hay resultados y algún motor no respondió", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [], unresponsive_engines: [["duckduckgo", "CAPTCHA"]] })));
    await expect(buscarEnSearxng("x", "http://localhost:8890")).rejects.toThrow("duckduckgo (CAPTCHA)");
  });

  it("devuelve la lista vacía si los motores respondieron y no hay nada", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [], unresponsive_engines: [] })));
    expect(await buscarEnSearxng("x", "http://localhost:8890")).toEqual([]);
  });

  it("conserva los resultados aunque falte un motor", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [{ url: "https://a.co/1" }], unresponsive_engines: [["yahoo", "HTTP error"]] })));
    expect(await buscarEnSearxng("x", "http://localhost:8890")).toHaveLength(1);
  });

  it("filtra el dominio antes de recortar a 8", async () => {
    const ajenos = Array.from({ length: 10 }, (_, i) => ({ url: `https://tienda.com/${i}` }));
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ results: [...ajenos, { url: "https://www.dane.gov.co/censo" }] })));
    const resultados = await buscarEnSearxng("censo", "http://localhost:8890", { dominios: ["dane.gov.co"] });
    expect(resultados.map((r) => r.url)).toEqual(["https://www.dane.gov.co/censo"]);
  });
});

describe("buscarEnTavily", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("busca en Colombia con la llave en el encabezado y normaliza los resultados", async () => {
    const fetchFalso = vi.fn(async () =>
      Response.json({
        results: [{ url: "https://ejemplo.gov.co/1", title: null, content: "y".repeat(1500), published_date: "2026-11-02" }],
      }),
    );
    vi.stubGlobal("fetch", fetchFalso);
    const resultados = await buscarEnTavily("calamidad Mocoa", "tvly-prueba");
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.tavily.com/search");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tvly-prueba");
    expect(JSON.parse(String(init.body))).toMatchObject({ query: "calamidad Mocoa", max_results: 8, country: "colombia" });
    expect(resultados).toEqual([
      { titulo: "https://ejemplo.gov.co/1", url: "https://ejemplo.gov.co/1", extracto: "y".repeat(1200), fecha: "2026-11-02" },
    ]);
  });

  it("falla con el código HTTP si Tavily no responde bien", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 401 })));
    await expect(buscarEnTavily("x", "tvly-mala")).rejects.toThrow("HTTP 401");
  });
});

describe("separarOperadores", () => {
  it("pasa site: y filetype:pdf a filtros y deja el resto de la consulta", () => {
    expect(separarOperadores("precio pupitre unipersonal filetype:pdf site:gov.co")).toEqual({
      consulta: "precio pupitre unipersonal", dominios: ["gov.co"], soloPdf: true,
    });
  });
  it("entiende varios sitios unidos con OR y entre paréntesis", () => {
    expect(separarOperadores("(site:dane.gov.co OR site:https://dnp.gov.co/) cobertura Cauca")).toEqual({
      consulta: "cobertura Cauca", dominios: ["dane.gov.co", "dnp.gov.co"], soloPdf: false,
    });
    expect(separarOperadores("site:dane.gov.co OR site:dnp.gov.co cobertura").consulta).toBe("cobertura");
  });
  it("descarta exclusiones, dominios inválidos y otros tipos de archivo", () => {
    expect(separarOperadores("APU aula -site:mercadolibre.com.co site:no_vale filetype:xlsx")).toEqual({
      consulta: "APU aula", dominios: [], soloPdf: false,
    });
  });
  it("no toca una consulta sin operadores", () => {
    expect(separarOperadores("  calamidad Mocoa 2026 ")).toEqual({ consulta: "calamidad Mocoa 2026", dominios: [], soloPdf: false });
  });
});

describe("búsqueda de PDF", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("en Tavily pide más resultados y pone primero los PDF", async () => {
    const urls = ["https://a.co/1", "https://b.gov.co/anexo.pdf", "https://c.co/2", "https://d.gov.co/apu.PDF?v=2"];
    const fetchFalso = vi.fn(async () => Response.json({ results: urls.map((url) => ({ url })) }));
    vi.stubGlobal("fetch", fetchFalso);
    const resultados = await buscarEnTavily("APU aula", "tvly-prueba", { soloPdf: true });
    const [, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ query: "APU aula", max_results: 20 });
    expect(resultados.map((r) => r.url)).toEqual([urls[1], urls[3], urls[0], urls[2]]);
  });

  it("en SearXNG escribe los operadores en la consulta", async () => {
    const fetchFalso = vi.fn(async () => Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetchFalso);
    await buscarEnSearxng("APU aula", "http://localhost:8890", { dominios: ["gov.co", "edu.co"], soloPdf: true });
    const url = new URL(String((fetchFalso.mock.calls[0] as unknown[])[0]));
    expect(url.searchParams.get("q")).toBe("(site:gov.co OR site:edu.co) APU aula filetype:pdf");
  });
});
