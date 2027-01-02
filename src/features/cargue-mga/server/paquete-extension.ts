import "server-only";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import manifest from "../../../../extension/manifest.json";

/** La versión que trae esta app. La extensión la compara con la suya y avisa si quedó vieja. */
export const VERSION_EXTENSION = manifest.version;

/** Nombre de la carpeta que queda al descomprimir. Es la misma en cada versión, para reemplazarla. */
const CARPETA = "Hugo para la MGA";

/** `next.config.ts` la incluye en la ruta que la descarga, con `outputFileTracingIncludes`. */
const EXTENSION = path.join(process.cwd(), "extension");

/** La extensión en un `.zip`, sin los ejemplos, que son para las pruebas. */
export async function empacarExtension() {
  const zip = new JSZip();
  const entradas = await readdir(EXTENSION, { recursive: true, withFileTypes: true });
  await Promise.all(
    entradas
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map((e) => path.join(e.parentPath, e.name))
      .map((ruta) => ({ ruta, nombre: path.relative(EXTENSION, ruta).split(path.sep).join("/") }))
      .filter(({ nombre }) => !nombre.startsWith("ejemplos/"))
      .map(async ({ ruta, nombre }) => zip.file(`${CARPETA}/${nombre}`, await readFile(ruta))),
  );
  if (!zip.file(`${CARPETA}/manifest.json`)) throw new Error("La extensión no viene con la app.");
  return { nombre: `Hugo para la MGA ${VERSION_EXTENSION}.zip`, bytes: await zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" }) };
}

export async function respuestaExtension() {
  const { nombre, bytes } = await empacarExtension();
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="hugo-mga.zip"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
      "Cache-Control": "no-store",
    },
  });
}
