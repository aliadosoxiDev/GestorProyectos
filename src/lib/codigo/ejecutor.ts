import "server-only";
import { spawn } from "node:child_process";
import { z } from "zod";
import { env } from "@/env";
import { MAX_RESPUESTA, SandboxNoDisponibleError } from "./sandbox";

export { SandboxNoDisponibleError };

/** Segundos que puede correr un script. */
export const LIMITE_SEGUNDOS = 60;

/** Margen para abrir el sandbox, copiar los archivos y revisar los Excel (hasta 40 s, LIMITE_REVISION en revision_excel.py), además de lo que corre el script. */
const MARGEN_MS = 55_000;

/** Lo que el corredor encontró en un Excel de un script que sí corrió (services/codigo/revision_excel.py). */
const revisionSchema = z.object({
  archivo: z.string(),
  /** El libro de entrada del que salió, si cambió uno que ya existía. */
  original: z.string().nullable(),
  /** Fórmulas que dan error y en el original no: el archivo no se entrega. */
  graves: z.array(z.string()),
  /** Lo que Hugo debe corregir. Si insiste, sale como aviso. */
  problemas: z.array(z.string()),
  /** Lo que el equipo debe saber: lo que ya venía mal, lo que se perdió y lo que no se pudo comprobar. */
  avisos: z.array(z.string()),
});

export type RevisionDelCorredor = z.infer<typeof revisionSchema>;

const resultadoSchema = z.object({
  estado: z.enum(["ok", "error", "tiempo"]),
  salida: z.string(),
  error: z.string(),
  archivos: z.record(z.string(), z.string()),
  omitidos: z.array(z.string()),
  // Una imagen anterior a la revisión por archivo no la trae: sus controles llegan como error del script.
  revision: z.array(revisionSchema).default([]),
});

export type ArchivoDelSandbox = { nombre: string; bytes: Uint8Array };

export type ResultadoCodigo = Omit<z.infer<typeof resultadoSchema>, "archivos"> & { archivos: ArchivoDelSandbox[] };

/** Si hay dónde ejecutar código: Docker en local o Vercel Sandbox en producción. */
export const hayEjecutorCodigo = () => Boolean(env.CODIGO_VERCEL_IMAGEN ?? env.CODIGO_IMAGEN);

/**
 * Las restricciones de cada ejecución en Docker. El código lo escribe un modelo que lee
 * documentos de terceros: sin red no puede sacar nada, y no recibe variables
 * de entorno, volúmenes ni el socket de Docker.
 */
export function argumentosDocker(nombre: string, imagen: string): string[] {
  return [
    "run", "--rm", "--interactive", "--name", nombre,
    "--pull", "never",
    "--network", "none",
    "--read-only",
    "--tmpfs", "/trabajo:rw,noexec,nosuid,nodev,size=512m,uid=10001,mode=0700",
    // LibreOffice abre ahí su canal interno y no acepta otra carpeta.
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=64m",
    "--memory", "2g", "--memory-swap", "2g", "--cpus", "2", "--pids-limit", "128",
    "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--log-driver", "none",
    imagen,
  ];
}

function correrEnDocker(
  solicitud: string,
  { imagen, limiteMs, cancelar }: { imagen: string; limiteMs: number; cancelar?: AbortSignal },
): Promise<string> {
  const nombre = `hugo-codigo-${crypto.randomUUID()}`;
  return new Promise<string>((resolve, reject) => {
    const proceso = spawn("docker", argumentosDocker(nombre, imagen), { stdio: ["pipe", "pipe", "pipe"] });
    const trozos: Buffer[] = [];
    let recibido = 0;
    let errores = "";
    let corte: Error | null = null;
    // Matar al cliente de Docker no detiene el contenedor: hay que pedírselo por su nombre.
    const detener = (motivo: Error) => {
      if (corte) return;
      corte = motivo;
      spawn("docker", ["kill", nombre], { stdio: "ignore" }).on("error", () => {});
      proceso.kill();
    };
    const reloj = setTimeout(() => detener(new SandboxNoDisponibleError("El contenedor no respondió a tiempo")), limiteMs);
    const alCancelar = () => detener(cancelar?.reason instanceof Error ? cancelar.reason : new Error("Ejecución cancelada"));
    cancelar?.addEventListener("abort", alCancelar, { once: true });
    const soltar = () => {
      clearTimeout(reloj);
      cancelar?.removeEventListener("abort", alCancelar);
    };

    proceso.stdout.on("data", (t: Buffer) => {
      recibido += t.length;
      if (recibido > MAX_RESPUESTA) detener(new SandboxNoDisponibleError("El contenedor devolvió demasiados datos"));
      else trozos.push(t);
    });
    proceso.stderr.on("data", (t: Buffer) => {
      if (errores.length < 4000) errores += t.toString("utf8");
    });
    proceso.on("error", (e) => {
      soltar();
      reject(corte ?? new SandboxNoDisponibleError(`No se pudo abrir Docker: ${e.message}`));
    });
    proceso.on("close", (salida) => {
      soltar();
      if (corte) reject(corte);
      else if (salida !== 0) reject(new SandboxNoDisponibleError(`El contenedor terminó con ${salida}: ${errores.slice(0, 500)}`));
      else resolve(Buffer.concat(trozos).toString("utf8"));
    });
    // Si el contenedor muere antes de leer la entrada, el motivo llega por `close`.
    proceso.stdin.on("error", () => {});
    proceso.stdin.end(solicitud);
  });
}

/**
 * Corre un script de Python en un sandbox nuevo que se borra al terminar.
 * Un script que falla o se pasa de tiempo es un resultado, no una excepción:
 * Hugo lee el error y lo corrige. `previos` son archivos de una ejecución
 * anterior del turno: quedan en salida/ y solo vuelven si el script los escribe.
 */
export async function ejecutarPython(
  { codigo, archivos, previos = [], limiteSegundos = LIMITE_SEGUNDOS }: { codigo: string; archivos: ArchivoDelSandbox[]; previos?: ArchivoDelSandbox[]; limiteSegundos?: number },
  cancelar?: AbortSignal,
): Promise<ResultadoCodigo> {
  cancelar?.throwIfAborted();
  const enBase64 = (lista: readonly ArchivoDelSandbox[]) => Object.fromEntries(lista.map((a) => [a.nombre, Buffer.from(a.bytes).toString("base64")]));
  const solicitud = JSON.stringify({ codigo, limiteSegundos, archivos: enBase64(archivos), ...(previos.length && { previos: enBase64(previos) }) });

  const limiteMs = limiteSegundos * 1000 + MARGEN_MS;

  let crudo: string;
  if (env.CODIGO_VERCEL_IMAGEN) {
    // Se carga aquí para que en local no haga falta el SDK de Vercel.
    const { correrEnVercel } = await import("./sandbox-vercel");
    crudo = await correrEnVercel(solicitud, { imagen: env.CODIGO_VERCEL_IMAGEN, limiteMs, cancelar });
  } else if (env.CODIGO_IMAGEN) {
    crudo = await correrEnDocker(solicitud, { imagen: env.CODIGO_IMAGEN, limiteMs, cancelar });
  } else {
    throw new SandboxNoDisponibleError("Falta CODIGO_IMAGEN o CODIGO_VERCEL_IMAGEN");
  }

  let leido: z.infer<typeof resultadoSchema>;
  try {
    leido = resultadoSchema.parse(JSON.parse(crudo));
  } catch {
    throw new SandboxNoDisponibleError("El sandbox devolvió una respuesta que no se pudo leer");
  }
  return {
    ...leido,
    archivos: Object.entries(leido.archivos).map(([n, base64]) => ({ nombre: n, bytes: new Uint8Array(Buffer.from(base64, "base64")) })),
  };
}
