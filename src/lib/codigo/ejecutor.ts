import "server-only";
import { spawn } from "node:child_process";
import { z } from "zod";
import { env } from "@/env";

/** Segundos que puede correr un script. */
export const LIMITE_SEGUNDOS = 60;

/** Margen para abrir el contenedor, copiar los archivos y recalcular los Excel (hasta 25 s), además de lo que corre el script. */
const MARGEN_MS = 55_000;

/** Lo más que se lee del contenedor: tres archivos de 10 MB en base64 y el texto. */
const MAX_RESPUESTA = 45 * 1024 * 1024;

const resultadoSchema = z.object({
  estado: z.enum(["ok", "error", "tiempo"]),
  salida: z.string(),
  error: z.string(),
  archivos: z.record(z.string(), z.string()),
  omitidos: z.array(z.string()),
});

export type ResultadoCodigo = Omit<z.infer<typeof resultadoSchema>, "archivos"> & { archivos: { nombre: string; bytes: Uint8Array }[] };

/** El contenedor no abrió o murió antes de responder (sin Docker, sin imagen, sin memoria). */
export class SandboxNoDisponibleError extends Error {}

/** Si hay dónde ejecutar código. Es un piloto local: en un despliegue nunca. */
export const hayEjecutorCodigo = () => Boolean(env.CODIGO_IMAGEN);

/**
 * Las restricciones de cada ejecución. El código lo escribe un modelo que lee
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

/**
 * Corre un script de Python en un contenedor nuevo que se borra al terminar.
 * Un script que falla o se pasa de tiempo es un resultado, no una excepción:
 * Hugo lee el error y lo corrige.
 */
export async function ejecutarPython(
  { codigo, archivos, limiteSegundos = LIMITE_SEGUNDOS }: { codigo: string; archivos: { nombre: string; bytes: Uint8Array }[]; limiteSegundos?: number },
  cancelar?: AbortSignal,
): Promise<ResultadoCodigo> {
  if (!env.CODIGO_IMAGEN) throw new SandboxNoDisponibleError("Falta CODIGO_IMAGEN");
  cancelar?.throwIfAborted();
  const nombre = `hugo-codigo-${crypto.randomUUID()}`;
  const solicitud = JSON.stringify({
    codigo,
    limiteSegundos,
    archivos: Object.fromEntries(archivos.map((a) => [a.nombre, Buffer.from(a.bytes).toString("base64")])),
  });

  const crudo = await new Promise<string>((resolve, reject) => {
    const proceso = spawn("docker", argumentosDocker(nombre, env.CODIGO_IMAGEN!), { stdio: ["pipe", "pipe", "pipe"] });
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
    const reloj = setTimeout(() => detener(new SandboxNoDisponibleError("El contenedor no respondió a tiempo")), limiteSegundos * 1000 + MARGEN_MS);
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

  let leido: z.infer<typeof resultadoSchema>;
  try {
    leido = resultadoSchema.parse(JSON.parse(crudo));
  } catch {
    throw new SandboxNoDisponibleError("El contenedor devolvió una respuesta que no se pudo leer");
  }
  return {
    ...leido,
    archivos: Object.entries(leido.archivos).map(([n, base64]) => ({ nombre: n, bytes: new Uint8Array(Buffer.from(base64, "base64")) })),
  };
}
