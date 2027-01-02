/**
 * Levanta el conector de Claude de la app en 127.0.0.1, con una base de
 * Postgres nueva y un proyecto inventado. Las herramientas, las instrucciones,
 * los controles y la base son los reales. Se reemplazan cinco piezas que salen
 * de este equipo o que piden una cuenta: ver REEMPLAZOS.
 */
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { createViteServer } from "vitest/node";
import { borrarBase, crearBaseMigrada } from "../../test/db/base-temporal.ts";
import type { Variante } from "./sembrar";

const RAIZ = path.resolve(import.meta.dirname, "../..");
const SIMULADO = path.join(import.meta.dirname, "simulado");

/** Módulo de la app y el que lo reemplaza, solo en este proceso. */
const REEMPLAZOS: Record<string, string> = {
  "src/features/mcp/server/autenticar.ts": "autenticar.ts",
  "src/lib/almacen/supabase.ts": "almacen.ts",
  "src/inngest/client.ts": "inngest.ts",
  "src/features/expediente/server/google-drive.ts": "google-drive.ts",
  "src/lib/ai/restituir-tildes.ts": "restituir-tildes.ts",
};

/** Nada de este proceso sale del equipo: un modelo, SECOP o Drive fallan en vez de cobrar o publicar. */
function cerrarLaRed() {
  const original = globalThis.fetch;
  globalThis.fetch = async (entrada, opciones) => {
    const url = new URL(entrada instanceof Request ? entrada.url : entrada);
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) throw new Error(`La prueba no sale a internet: ${url.hostname}`);
    return original(entrada, opciones);
  };
}

export type Llamada = { herramienta: string; entrada: Record<string, unknown>; error: boolean; respuesta: string; ms: number };

/** Uno por proceso: la app abre su conexión a la base al importarse. El primer caso es el del pedido y los demás le hacen compañía en la cartera. */
export async function montar({ casos, carpeta, variante }: { casos: string[]; carpeta: string; variante?: Variante }) {
  const base = `gestor_mcp_${process.pid}_${Date.now()}`;
  const archivos = path.join(carpeta, "archivos");
  await mkdir(archivos, { recursive: true });
  // `@/env` exige estas variables. Ninguna es una cuenta de verdad.
  Object.assign(process.env, {
    DATABASE_URL: await crearBaseMigrada(base),
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "relleno", SUPABASE_SECRET_KEY: "relleno",
    IA_PROVEEDOR: "local", IA_LOCAL_URL: "http://127.0.0.1:1", ANTHROPIC_API_KEY: "",
    LATEX_URL: process.env.LATEX_URL ?? "http://127.0.0.1:8891", LATEX_TOKEN: process.env.LATEX_TOKEN ?? "solo-local-gestor-proyectos-latex",
    MCP_PRUEBA_ARCHIVOS: archivos,
  });
  cerrarLaRed();

  const vite = await createViteServer({
    root: RAIZ, configFile: false, logLevel: "error", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    resolve: { alias: { "@": path.join(RAIZ, "src"), "@test": path.join(RAIZ, "test"), "server-only": path.join(RAIZ, "test/mocks/server-only.ts") } },
    plugins: [{
      name: "piezas-simuladas", enforce: "pre",
      async resolveId(id, importador) {
        if (importador?.startsWith(SIMULADO)) return null;
        const real = await this.resolve(id, importador, { skipSelf: true });
        const reemplazo = real && REEMPLAZOS[path.relative(RAIZ, real.id)];
        return reemplazo ? path.join(SIMULADO, reemplazo) : null;
      },
    }],
  });
  const cargar = <T,>(ruta: string) => vite.ssrLoadModule(path.join(RAIZ, ruta)) as Promise<T>;
  const { CASOS } = await cargar<typeof import("./casos")>("scripts/mcp-prueba/casos.ts");
  const { sembrar } = await cargar<typeof import("./sembrar")>("scripts/mcp-prueba/sembrar.ts");
  const ids: string[] = [];
  for (const [i, nombre] of casos.entries()) {
    if (!CASOS[nombre]) throw new Error(`No hay un caso «${nombre}». Hay: ${Object.keys(CASOS).join(", ")}.`);
    ids.push(await sembrar(CASOS[nombre], i === 0 ? variante : undefined));
  }
  const { atenderMcp } = await cargar<typeof import("@/features/mcp/server/servidor")>("src/features/mcp/server/servidor.ts");
  const { archivosDeSkills } = await cargar<typeof import("@/features/mcp/server/skills")>("src/features/mcp/server/skills.ts");
  const { extraerTexto } = await cargar<typeof import("@/lib/documentos/extraer-texto")>("src/lib/documentos/extraer-texto.ts");
  const { fotografiar } = await cargar<typeof import("./foto")>("scripts/mcp-prueba/foto.ts");

  const llamadas: Llamada[] = [];
  let anunciado = "";
  const http = createServer(async (req, res) => {
    const cuerpo = Buffer.concat(await req.toArray());
    const inicio = Date.now();
    const respuesta = await atenderMcp(
      new Request(`http://${req.headers.host}${req.url}`, {
        method: req.method, headers: req.headers as Record<string, string>, ...(cuerpo.length > 0 && { body: cuerpo }),
      }),
    );
    const texto = await respuesta.text();
    const pedido = cuerpo.length > 0 ? JSON.parse(cuerpo.toString()) : {};
    const mensaje = /^data: (\{.*)$/m.exec(texto)?.[1] ?? texto;
    if (pedido.method === "tools/list") anunciado = mensaje;
    if (pedido.method === "tools/call") {
      const { result, error } = JSON.parse(mensaje);
      llamadas.push({
        herramienta: pedido.params.name, entrada: pedido.params.arguments ?? {}, error: Boolean(error || result?.isError),
        respuesta: error ? JSON.stringify(error) : result.content.map((c: { text?: string }) => c.text ?? "").join("\n"), ms: Date.now() - inicio,
      });
    }
    res.writeHead(respuesta.status, Object.fromEntries(respuesta.headers)).end(texto);
  });
  await new Promise<void>((listo) => http.listen(0, "127.0.0.1", listo));

  return {
    url: `http://127.0.0.1:${(http.address() as AddressInfo).port}/api/mcp`,
    llamadas, skills: archivosDeSkills, anunciado: () => anunciado, archivos,
    fotos: () => Promise.all(ids.map(fotografiar)),
    /** El texto de un archivo entregado, con el extractor de la app. */
    textoDe: async (nombre: string, contenido: Uint8Array) => {
      const mimeType = nombre.endsWith(".pdf") ? "application/pdf" : nombre.endsWith(".docx") ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      return (await extraerTexto({ nombre, mimeType, contenido })).texto ?? "";
    },
    async cerrar() {
      http.close();
      http.closeAllConnections();
      await vite.close();
      await borrarBase(base);
    },
  };
}
