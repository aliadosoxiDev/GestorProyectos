import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { tool } from "ai";
import { z } from "zod";
import { env } from "@/env";
import { recortarTexto } from "@/lib/documentos/recortar-texto";
import { htmlATexto } from "@/lib/documentos/texto-office";
import { leerPdf } from "@/lib/documentos/texto-pdf";

/**
 * Búsqueda en internet para los modelos que no buscan solos (DeepSeek en
 * DeepInfra y el worker local). Claude busca en el servidor de Anthropic, pero
 * los demás solo saben pedir herramientas. Por eso se les dan dos que ejecuta
 * la app: `buscar_web` consulta Tavily (`TAVILY_API_KEY`) o, sin llave, el
 * SearXNG local (`infra/searxng/compose.yml`), y `leer_pagina` trae el texto
 * de una página o un PDF de los resultados.
 */

/** Resultados por búsqueda que ve el modelo. */
const RESULTADOS_POR_BUSQUEDA = 8;
/** Caracteres de una página que se le pasan al modelo (unos 4.000 tokens). */
const MAX_CARACTERES_PAGINA = 12_000;
/** Bytes que se descargan de una página o un PDF. */
const MAX_BYTES_PAGINA = 15 * 1024 * 1024;
const TIMEOUT_BUSQUEDA_MS = 20_000;
const TIMEOUT_PAGINA_MS = 20_000;
const MAX_REDIRECCIONES = 4;

export type FuenteWeb = { url: string; titulo: string | null };

/**
 * Lo que dejó una investigación con las herramientas locales: las páginas que
 * el modelo recibió (resultados y lecturas) y cuántas búsquedas hizo.
 */
export type RegistroBusquedaLocal = { fuentes: Map<string, string | null>; busquedas: number };

const resultadoSearxSchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().optional(),
      content: z.string().optional(),
      publishedDate: z.string().nullish(),
    }).loose(),
  ),
}).loose();

/** Consulta el SearXNG local en formato JSON. */
export async function buscarEnSearxng(consulta: string, urlBase: string): Promise<ResultadoBusqueda[]> {
  const url = new URL("/search", urlBase);
  url.search = new URLSearchParams({ q: consulta, format: "json", language: "es-CO" }).toString();
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_BUSQUEDA_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`SearXNG respondió HTTP ${res.status}`);
  const { results } = resultadoSearxSchema.parse(await res.json());
  return results.slice(0, RESULTADOS_POR_BUSQUEDA).map((r) => ({
    titulo: r.title?.trim() || r.url,
    url: r.url,
    extracto: (r.content ?? "").trim().slice(0, 400),
    fecha: r.publishedDate ?? null,
  }));
}

type ResultadoBusqueda = { titulo: string; url: string; extracto: string; fecha: string | null };

const resultadoTavilySchema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
      content: z.string().nullish(),
      published_date: z.string().nullish(),
    }).loose(),
  ),
}).loose();

/** Consulta la API de búsqueda de Tavily (un crédito por búsqueda básica). */
export async function buscarEnTavily(consulta: string, llave: string): Promise<ResultadoBusqueda[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${llave}` },
    body: JSON.stringify({ query: consulta, search_depth: "basic", max_results: RESULTADOS_POR_BUSQUEDA, country: "colombia" }),
    signal: AbortSignal.timeout(TIMEOUT_BUSQUEDA_MS),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Tavily respondió HTTP ${res.status}`);
  const { results } = resultadoTavilySchema.parse(await res.json());
  return results.map((r) => ({
    titulo: r.title?.trim() || r.url,
    url: r.url,
    extracto: (r.content ?? "").trim().slice(0, 400),
    fecha: r.published_date ?? null,
  }));
}

/** El buscador configurado: Tavily si hay llave, si no SearXNG, o null si no hay ninguno. */
function buscador(): ((consulta: string) => Promise<ResultadoBusqueda[]>) | null {
  const { TAVILY_API_KEY: llave, SEARXNG_URL: urlBase } = env;
  if (llave) return (consulta) => buscarEnTavily(consulta, llave);
  if (urlBase) return (consulta) => buscarEnSearxng(consulta, urlBase);
  return null;
}

/** IPv4 o IPv6 de la máquina o de una red privada: la app no debe leerlas por pedido del modelo. */
export function esIpPrivada(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (isIP(v) === 4) {
    const [a, b] = v.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (isIP(v) === 6) {
    // Forma canónica: `new URL` reescribe `::ffff:127.0.0.1` como `::ffff:7f00:1`
    // y compacta los ceros, así una misma IP no se cuela con otra escritura.
    const canonica = new URL(`http://[${v}]/`).hostname.slice(1, -1);
    const mapeada = canonica.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (mapeada) {
      const [alto, bajo] = [parseInt(mapeada[1], 16), parseInt(mapeada[2], 16)];
      return esIpPrivada(`${alto >> 8}.${alto & 255}.${bajo >> 8}.${bajo & 255}`);
    }
    // `::/80` (sin especificar, loopback, IPv4 compatible), NAT64 con una IPv4
    // dentro, únicas locales, de enlace local y multicast.
    return canonica.startsWith("::") || /^64:ff9b:/.test(canonica) || /^(fc|fd|fe[89ab]|ff)/.test(canonica);
  }
  return false;
}

/**
 * Una página leída del texto de una web puede pedirle al modelo que abra
 * `http://localhost:…` (Supabase, Inngest, el worker). Solo se leen http(s)
 * públicos: se rechaza el nombre y también la IP a la que resuelve.
 */
export async function urlPublica(texto: string): Promise<URL | null> {
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return null;
  if (isIP(host)) return esIpPrivada(host) ? null : url;
  try {
    const direcciones = await lookup(host, { all: true });
    return direcciones.length > 0 && direcciones.every((d) => !esIpPrivada(d.address)) ? url : null;
  } catch {
    return null;
  }
}

/** Entidades con nombre que dejan las páginas en español (las numéricas se decodifican aparte). */
const ENTIDADES_ES: Record<string, string> = {
  aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", Aacute: "Á", Eacute: "É", Iacute: "Í", Oacute: "Ó", Uacute: "Ú",
  ntilde: "ñ", Ntilde: "Ñ", uuml: "ü", Uuml: "Ü", iexcl: "¡", iquest: "¿", ordm: "º", ordf: "ª", deg: "°", euro: "€", copy: "©",
  laquo: "«", raquo: "»", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", hellip: "...", ndash: "-", mdash: "-", middot: ".",
};

/** HTML de una página web a texto: sin scripts, estilos ni el menú y el pie del sitio. */
export function textoDePagina(html: string): { titulo: string | null; texto: string } {
  const titulo = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/\s+/g, " ").trim() || null;
  const cuerpo = (html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe|template)\b[\s\S]*?<\/\1>/gi, "")
    // htmlATexto espera etiquetas en minúscula, como las produce mammoth.
    .replace(/<(\/?)([A-Za-z][A-Za-z0-9]*)/g, (_, cierre: string, nombre: string) => `<${cierre}${nombre.toLowerCase()}`)
    .replace(/<\/(div|section|article|main|h[1-6]|li|tr)>/g, (m) => `${m}\n`);
  const texto = htmlATexto(cuerpo)
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (_, e: string) => ENTIDADES_ES[e] ?? " ");
  return { titulo, texto };
}

/** Descarga siguiendo redirecciones, revisando cada salto para no terminar en la red local. */
async function descargar(inicial: URL): Promise<{ url: URL; tipo: string; cuerpo: Uint8Array }> {
  let url = inicial;
  for (let salto = 0; salto <= MAX_REDIRECCIONES; salto++) {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_PAGINA_MS),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; GestorProyectos/1.0)", Accept: "text/html,application/pdf;q=0.9,*/*;q=0.5" },
      cache: "no-store",
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      const siguiente = await urlPublica(new URL(res.headers.get("location")!, url).href);
      if (!siguiente) throw new Error("La página redirige a una dirección que no es pública");
      url = siguiente;
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES_PAGINA) throw new Error("El archivo es demasiado grande");
    const cuerpo = new Uint8Array(await res.arrayBuffer());
    if (cuerpo.byteLength > MAX_BYTES_PAGINA) throw new Error("El archivo es demasiado grande");
    return { url, tipo: res.headers.get("content-type") ?? "", cuerpo };
  }
  throw new Error("Demasiadas redirecciones");
}

async function leerPagina(direccion: string): Promise<{ url: string; titulo: string | null; texto: string }> {
  const inicial = await urlPublica(direccion);
  if (!inicial) throw new Error("Solo se leen direcciones http(s) públicas");
  const { url, tipo, cuerpo } = await descargar(inicial);
  if (tipo.includes("application/pdf") || url.pathname.toLowerCase().endsWith(".pdf")) {
    const { texto } = await leerPdf(cuerpo);
    if (!texto) throw new Error("El PDF es escaneado y no tiene texto");
    return { url: url.href, titulo: null, texto: recortarTexto(texto, MAX_CARACTERES_PAGINA) };
  }
  if (!tipo.includes("html") && !tipo.startsWith("text/")) throw new Error(`Tipo de archivo no soportado: ${tipo || "desconocido"}`);
  const html = new TextDecoder().decode(cuerpo);
  const { titulo, texto } = tipo.includes("html") ? textoDePagina(html) : { titulo: null, texto: html };
  return { url: url.href, titulo, texto: recortarTexto(texto, MAX_CARACTERES_PAGINA) };
}

/**
 * Herramientas de búsqueda para DeepSeek o el worker local, o null si no hay
 * buscador configurado (`TAVILY_API_KEY` ni `SEARXNG_URL`). Cada llamada anota
 * en `registro` las búsquedas y las páginas que el modelo recibió: son las
 * fuentes que puede citar.
 */
export function herramientasBusqueda({ maxBusquedas, registro }: { maxBusquedas: number; registro: RegistroBusquedaLocal }) {
  const buscar = buscador();
  if (!buscar) return null;
  let lecturas = 0;
  // Leer páginas aporta más que buscar de nuevo, pero también tiene tope.
  const maxLecturas = maxBusquedas * 2;

  return {
    buscar_web: tool({
      description:
        "Busca en internet y devuelve título, URL y un extracto de cada resultado. " +
        `Tienes ${maxBusquedas} búsquedas en total: usa consultas concretas (lugar, entidad, año) en vez de genéricas. ` +
        "El extracto es corto: para sacar cifras lee la página con `leer_pagina`.",
      inputSchema: z.object({
        consulta: z.string().min(2).describe("Lo que se busca, por ejemplo 'calamidad pública Mocoa 2026 decreto'."),
      }),
      execute: async ({ consulta }) => {
        if (registro.busquedas >= maxBusquedas) {
          return { error: `Ya usaste las ${maxBusquedas} búsquedas. Escribe el informe con lo que encontraste.` };
        }
        registro.busquedas++;
        try {
          const resultados = await buscar(consulta);
          for (const r of resultados) if (!registro.fuentes.has(r.url)) registro.fuentes.set(r.url, r.titulo);
          return { resultados, restantes: maxBusquedas - registro.busquedas };
        } catch (err) {
          return { error: `La búsqueda falló: ${err instanceof Error ? err.message : String(err)}` };
        }
      },
    }),

    leer_pagina: tool({
      description:
        "Lee el texto de una página web o un PDF por su URL (las de los resultados de `buscar_web`). " +
        `Devuelve hasta ${MAX_CARACTERES_PAGINA.toLocaleString("es-CO")} caracteres. Puedes leer ${maxLecturas} páginas en total.`,
      inputSchema: z.object({
        url: z.string().describe("URL completa, con http:// o https://."),
      }),
      execute: async ({ url }) => {
        if (lecturas >= maxLecturas) {
          return { error: `Ya leíste ${maxLecturas} páginas. Escribe el informe con lo que encontraste.` };
        }
        lecturas++;
        try {
          const pagina = await leerPagina(url);
          registro.fuentes.set(pagina.url, pagina.titulo ?? registro.fuentes.get(pagina.url) ?? null);
          return pagina;
        } catch (err) {
          return { url, error: `No se pudo leer: ${err instanceof Error ? err.message : String(err)}` };
        }
      },
    }),
  };
}
