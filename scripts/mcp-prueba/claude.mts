/** Una conversación con `claude -p` que solo ve el conector de la prueba. */
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";

/** Lo que Claude sabe antes de abrir el conector: lo mínimo, para no darle pistas que en la app no tendría. */
const SISTEMA = "Eres Claude, el asistente de Anthropic. Hablas en la aplicación de Claude con una persona que conectó Hugo, de Aliados Oxi. Hoy es 1 de enero de 2027. Contesta en español.";
/** Claude Code guarda en un archivo lo que pase de este tope. Así recibe lo mismo que la app, unos 150.000 caracteres. */
const TOPE_RESULTADO = "60000";

export type Uso = { entrada: number; cacheEscrita: number; cacheLeida: number; salida: number; costoUsd: number };
export type Conversacion = { respuestas: string[]; herramientas: string[]; servidores: { name: string; status: string }[]; uso: Uso; ms: number; ventana: Record<string, number>; rechazosDePermiso: number };

type Evento = {
  type: string; subtype?: string; result?: string; is_error?: boolean; total_cost_usd?: number; tools?: string[]; mcp_servers?: { name: string; status: string }[];
  usage?: Record<string, number>; permission_denials?: unknown[];
  rate_limit_info?: { unifiedWindows?: Record<string, { utilization: number }> };
};

/** La sesión de Claude de este equipo, sin lo que heredaría de otra sesión abierta ni una llave de API. */
function entorno(): NodeJS.ProcessEnv {
  const limpio = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(CLAUDE|ANTHROPIC|AI_AGENT|ORCA|DATABASE_URL|MCP_)/.test(k)));
  return { ...(limpio as NodeJS.ProcessEnv), MAX_MCP_OUTPUT_TOKENS: TOPE_RESULTADO, MCP_TOOL_TIMEOUT: "240000" };
}

export async function conversar({ url, modelo, turnos, esperaEntreTurnos = 0 }: { url: string; modelo: string; turnos: string[]; esperaEntreTurnos?: number }): Promise<Conversacion> {
  const vacia = await mkdtemp(path.join(tmpdir(), "mcp-prueba-"));
  const inicio = Date.now();
  const proceso = spawn(
    "claude",
    [
      "-p", "--model", modelo, "--input-format", "stream-json", "--output-format", "stream-json", "--verbose",
      "--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: { hugo: { type: "http", url } } }),
      "--tools", "", "--allowedTools", "mcp__hugo", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--system-prompt", SISTEMA,
    ],
    { cwd: vacia, env: entorno(), stdio: ["pipe", "pipe", "pipe"] },
  );
  let errores = "";
  proceso.stderr.on("data", (d) => (errores += d));
  const pendientes = [...turnos];
  const decir = () => proceso.stdin.write(`${JSON.stringify({ type: "user", message: { role: "user", content: pendientes.shift() } })}\n`);
  const r: Conversacion = { respuestas: [], herramientas: [], servidores: [], uso: { entrada: 0, cacheEscrita: 0, cacheLeida: 0, salida: 0, costoUsd: 0 }, ms: 0, ventana: {}, rechazosDePermiso: 0 };
  decir();
  for await (const linea of createInterface({ input: proceso.stdout })) {
    const e = JSON.parse(linea) as Evento;
    if (e.type === "system" && e.subtype === "init") {
      r.herramientas = e.tools ?? [];
      r.servidores = e.mcp_servers ?? [];
      const ajenas = r.herramientas.filter((h) => !h.startsWith("mcp__hugo__"));
      if (ajenas.length > 0) { proceso.kill(); throw new Error(`Claude ve herramientas que no son de la prueba: ${ajenas.join(", ")}`); }
    }
    for (const [v, { utilization }] of Object.entries(e.rate_limit_info?.unifiedWindows ?? {})) r.ventana[v] = utilization;
    if (e.type !== "result") continue;
    // Sin cupo no hay nada que medir: se corta en vez de contarlo como una falla del conector.
    if (e.is_error && /hit your .*limit/i.test(e.result ?? "")) { proceso.kill(); throw new Error(`SIN_CUPO: ${e.result}`); }
    r.respuestas.push(e.is_error ? `[ERROR] ${e.result ?? e.subtype}` : (e.result ?? ""));
    const u = e.usage ?? {};
    r.uso.entrada += u.input_tokens ?? 0;
    r.uso.cacheEscrita += u.cache_creation_input_tokens ?? 0;
    r.uso.cacheLeida += u.cache_read_input_tokens ?? 0;
    r.uso.salida += u.output_tokens ?? 0;
    r.uso.costoUsd = e.total_cost_usd ?? r.uso.costoUsd;
    r.rechazosDePermiso += e.permission_denials?.length ?? 0;
    if (pendientes.length === 0) { proceso.stdin.end(); continue; }
    await new Promise((listo) => setTimeout(listo, esperaEntreTurnos));
    decir();
  }
  r.ms = Date.now() - inicio - esperaEntreTurnos * (turnos.length - 1);
  await rm(vacia, { recursive: true, force: true });
  if (r.respuestas.length < turnos.length) throw new Error(`claude terminó antes de contestar todo: ${errores.slice(-500)}`);
  return r;
}
