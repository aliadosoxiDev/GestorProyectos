import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** Logo de Aliados Oxi leído del disco, con sus dimensiones en píxeles. */
export type LogoAliados = {
  nombre: string;
  bytes: Uint8Array;
  extension: "png";
  ancho: number;
  alto: number;
};

/**
 * El logo de Aliados viene con la app. Se lee del disco: `next.config.ts` lo
 * incluye en las rutas que arman documentos con `outputFileTracingIncludes`.
 */
export const RUTA_LOGO_ALIADOS = path.join(process.cwd(), "src/lib/documentos/aliados.png");

let cache: Promise<LogoAliados | null> | null = null;

function leerDimensionesPng(bytes: Uint8Array): { ancho: number; alto: number } | null {
  if (bytes.length < 24) return null;
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (vista.getUint32(0) !== 0x89504e47 || vista.getUint32(4) !== 0x0d0a1a0a) return null;
  return { ancho: vista.getUint32(16), alto: vista.getUint32(20) };
}

/** Lee una sola vez el logo oficial de Aliados Oxi para incrustarlo en Word y PDF. */
export function leerLogoAliados(): Promise<LogoAliados | null> {
  if (!cache) {
    cache = readFile(RUTA_LOGO_ALIADOS)
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        const dim = leerDimensionesPng(bytes);
        return dim ? { nombre: "Aliados Oxi", bytes, extension: "png" as const, ...dim } : null;
      })
      .catch(() => null);
  }
  return cache;
}
