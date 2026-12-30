import "server-only";
import type { ToolSet } from "ai";

/** Una llamada a una herramienta con lo que devolvió. */
type Llamada = { toolName: string; input: unknown; output: unknown };

/** Cuánto espera un turno a una herramienta. El código (60 s) y el compilador tienen su propio límite, más corto. */
const LIMITE_MS = 150_000;
/** Desde cuántas llamadas seguidas iguales, o fallos seguidos de la misma herramienta, se le avisa a Hugo. */
const DESDE_AVISAR = 3;

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Los mismos datos dan la misma clave aunque el modelo escriba los campos en otro orden. */
function claveDe(valor: unknown): string {
  return JSON.stringify(valor, (_, v: unknown) => (esObjeto(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v)) ?? "";
}

/** Espera la herramienta hasta el límite. Al vencerse, `alVencer` corta lo que siga corriendo. */
function conLimite<T>(trabajo: Promise<T>, ms: number, alVencer: () => T): Promise<T> {
  let reloj: ReturnType<typeof setTimeout>;
  const vencido = new Promise<T>((resolve) => {
    reloj = setTimeout(() => resolve(alVencer()), ms);
  });
  return Promise.race([trabajo, vencido]).finally(() => clearTimeout(reloj));
}

/**
 * El control común de las herramientas de un turno, para no repetirlo en cada
 * una. No cambia lo que devuelven, salvo en tres casos:
 *
 * - Una que se demora más de `limiteMs` se corta y devuelve un error.
 * - Una que lanza una excepción devuelve un error que dice qué hacer. El
 *   detalle queda en los registros: a Hugo no le sirve y puede traer datos internos.
 * - Con la misma llamada repetida, o varios fallos seguidos de la misma
 *   herramienta, el resultado trae un `avisoControl`. Avisa y no bloquea:
 *   repetir a veces es lo correcto.
 *
 * El aviso va en el resultado y no en las instrucciones: lo ya enviado no
 * cambia y sigue saliendo de la caché. No recorta los resultados largos: las
 * que leen textos ya los entregan por tramos.
 */
export function controlarHerramientas<H extends ToolSet>(herramientas: H, { alLlamar, limiteMs = LIMITE_MS }: { alLlamar?: (llamada: Llamada) => void; limiteMs?: number } = {}): H {
  let anterior = "";
  let iguales = 0;
  const fallos = new Map<string, number>();

  const avisoDe = (toolName: string, output: Record<string, unknown>, repetidas: number): string | null => {
    const seguidos = "error" in output ? (fallos.get(toolName) ?? 0) + 1 : 0;
    fallos.set(toolName, seguidos);
    if (repetidas >= DESDE_AVISAR) {
      return `Van ${repetidas} llamadas seguidas a ${toolName} con los mismos datos, y el resultado no va a cambiar. Usa lo que ya tienes, cambia los datos o contesta.`;
    }
    if (seguidos >= DESDE_AVISAR) {
      return `Van ${seguidos} fallos seguidos de ${toolName}. No insistas con otra variación: lee el error completo, prueba un camino más simple u otra herramienta, o dile al equipo qué no pudiste hacer.`;
    }
    return null;
  };

  return Object.fromEntries(
    Object.entries(herramientas).map(([toolName, h]) => {
      const ejecutar = h.execute;
      if (!ejecutar) return [toolName, h];
      const execute = async (input: unknown, opciones: Parameters<typeof ejecutar>[1]) => {
        const clave = `${toolName} ${claveDe(input)}`;
        iguales = clave === anterior ? iguales + 1 : 1;
        anterior = clave;
        const repetidas = iguales;

        const corte = new AbortController();
        const abortSignal = opciones.abortSignal ? AbortSignal.any([opciones.abortSignal, corte.signal]) : corte.signal;
        let output: unknown;
        try {
          output = await conLimite<unknown>(Promise.resolve(ejecutar(input as never, { ...opciones, abortSignal })), limiteMs, () => {
            corte.abort();
            console.error(`${toolName}: pasó de ${limiteMs / 1000} segundos y se cortó`);
            return { error: `${toolName} no contestó en ${Math.round(limiteMs / 1000)} segundos y se cortó. Pide menos en una llamada o sigue con otra herramienta, y no des por hecho lo que pediste.` };
          });
        } catch (error) {
          // La persona detuvo la respuesta: el turno entero se corta.
          if (opciones.abortSignal?.aborted) throw error;
          console.error(`${toolName}:`, error);
          output = { error: `${toolName} falló por un problema interno y no por los datos que mandaste. Intenta una vez más. Si vuelve a fallar, sigue con otra herramienta y dile al equipo qué quedó sin hacer.` };
        }
        if (esObjeto(output)) {
          const avisoControl = avisoDe(toolName, output, repetidas);
          if (avisoControl) output = { ...output, avisoControl };
        }
        alLlamar?.({ toolName, input, output });
        return output;
      };
      return [toolName, { ...h, execute }];
    }),
  ) as H;
}
