import "server-only";
import { Sandbox } from "@vercel/sandbox";
import { MAX_RESPUESTA, SandboxNoDisponibleError } from "./sandbox";

const SOLICITUD = "/tmp/solicitud.json";
const RESPUESTA = "/tmp/respuesta.json";

/** Vercel no corre el ENTRYPOINT de la imagen: hay que lanzar el corredor. */
const COMANDO = `exec /usr/local/bin/python3 -I /app/corredor.py < ${SOLICITUD} > ${RESPUESTA}`;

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
    sandbox = await Sandbox.create({
      image: imagen,
      networkPolicy: "deny-all",
      persistent: false,
      resources: { vcpus: 2 },
      // Si la app muere antes de borrarla, la microVM se apaga sola.
      timeout: limiteMs,
      signal,
    });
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
