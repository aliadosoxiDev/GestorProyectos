import "server-only";
import { setTimeout as esperar } from "node:timers/promises";
import { Sandbox } from "@vercel/sandbox";
import { MAX_RESPUESTA, SandboxNoDisponibleError } from "./sandbox";

const SOLICITUD = "/tmp/solicitud.json";
const RESPUESTA = "/tmp/respuesta.json";

/**
 * Vercel corre los comandos con el usuario de la imagen, pero le deja todas las
 * capacidades de root: sin quitarlas, un script escribe donde quiera.
 */
const SIN_PRIVILEGIOS = "setpriv --inh-caps=-all --ambient-caps=-all --bounding-set=-all --no-new-privs";

/** Vercel no corre el ENTRYPOINT de la imagen: hay que lanzar el corredor. */
const COMANDO = `exec ${SIN_PRIVILEGIOS} /usr/local/bin/python3 -I /app/corredor.py < ${SOLICITUD} > ${RESPUESTA}`;

/** Vercel limita cuántas microVM se abren por minuto y, al pasarse, pide esperar unos segundos. */
const ESPERAS_MS = [4_000, 8_000, 12_000];
const sinCupo = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status === 429;

async function abrir(opciones: Parameters<typeof Sandbox.create>[0], signal: AbortSignal): Promise<Sandbox> {
  for (const ms of ESPERAS_MS) {
    try {
      return await Sandbox.create(opciones);
    } catch (error) {
      if (!sinCupo(error)) throw error;
      // Con algo de azar, para que varias que esperan no vuelvan a la vez.
      await esperar(ms * (0.75 + Math.random() / 2), undefined, { signal });
    }
  }
  return Sandbox.create(opciones);
}

/**
 * Corre la solicitud en una microVM nueva de Vercel y la borra al terminar.
 * Sin red desde que se crea, sin variables de entorno y sin guardar su disco.
 */
export async function correrEnVercel(
  solicitud: string,
  { imagen, limiteMs, cancelar }: { imagen: string; limiteMs: number; cancelar?: AbortSignal },
): Promise<string> {
  const reloj = AbortSignal.timeout(limiteMs);
  const signal = cancelar ? AbortSignal.any([cancelar, reloj]) : reloj;
  let sandbox: Sandbox | undefined;
  try {
    sandbox = await abrir(
      {
        image: imagen,
        networkPolicy: "deny-all",
        persistent: false,
        resources: { vcpus: 2 },
        // Si la app muere antes de borrarla, la microVM se apaga sola.
        timeout: limiteMs,
        signal,
      },
      signal,
    );
    await sandbox.writeFiles([{ path: SOLICITUD, content: Buffer.from(solicitud) }], { signal });
    const fin = await sandbox.runCommand({ cmd: "sh", args: ["-c", COMANDO], signal });
    if (fin.exitCode !== 0) {
      throw new SandboxNoDisponibleError(`El corredor terminó con ${fin.exitCode}: ${(await fin.stderr({ signal })).slice(0, 500)}`);
    }
    const respuesta = await sandbox.readFile({ path: RESPUESTA }, { signal });
    if (!respuesta) throw new SandboxNoDisponibleError("El corredor no dejó respuesta");
    // Se corta mientras llega: un script puede escribir en ese archivo hasta llenar el disco.
    const trozos: Buffer[] = [];
    let recibido = 0;
    for await (const trozo of respuesta) {
      const bytes = Buffer.from(trozo);
      recibido += bytes.length;
      if (recibido > MAX_RESPUESTA) throw new SandboxNoDisponibleError("El sandbox devolvió demasiados datos");
      trozos.push(bytes);
    }
    return Buffer.concat(trozos).toString("utf8");
  } catch (error) {
    if (cancelar?.aborted) throw cancelar.reason;
    if (error instanceof SandboxNoDisponibleError) throw error;
    if (reloj.aborted) throw new SandboxNoDisponibleError("El sandbox no respondió a tiempo", { cause: error });
    throw new SandboxNoDisponibleError(`Falló Vercel Sandbox: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  } finally {
    // Con su propio límite: también se borra cuando el equipo canceló el turno.
    await sandbox?.delete({ signal: AbortSignal.timeout(10_000) }).catch((e: unknown) => console.error("No se pudo borrar el sandbox:", e));
  }
}
