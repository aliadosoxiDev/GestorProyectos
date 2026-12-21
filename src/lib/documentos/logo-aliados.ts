import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

/** Logo institucional leído del disco, con sus dimensiones en píxeles. */
export type LogoAliados = {
  nombre: string;
  bytes: Uint8Array;
  extension: "png";
  ancho: number;
  alto: number;
};

/**
 * Los logos institucionales (Aliados Oxi y Sociedad de Mejoras de Pereira)
 * vienen con la app. Se leen del disco: `next.config.ts` los incluye en las
 * rutas que arman documentos con `outputFileTracingIncludes`.
 */
export const RUTA_LOGO_ALIADOS = path.join(process.cwd(), "src/lib/documentos/aliados.png");
export const RUTA_LOGO_SMP = path.join(process.cwd(), "src/lib/documentos/smp.png");

const cache = new Map<string, Promise<LogoAliados | null>>();

function leerDimensionesPng(bytes: Uint8Array): { ancho: number; alto: number } | null {
  if (bytes.length < 24) return null;
  const vista = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (vista.getUint32(0) !== 0x89504e47 || vista.getUint32(4) !== 0x0d0a1a0a) return null;
  return { ancho: vista.getUint32(16), alto: vista.getUint32(20) };
}

function leerLogoPng(ruta: string, nombre: string): Promise<LogoAliados | null> {
  let promesa = cache.get(ruta);
  if (!promesa) {
    promesa = readFile(ruta)
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        const dim = leerDimensionesPng(bytes);
        return dim ? { nombre, bytes, extension: "png" as const, ...dim } : null;
      })
      .catch(() => null);
    cache.set(ruta, promesa);
  }
  return promesa;
}

/** Lee una sola vez el logo oficial de Aliados Oxi para incrustarlo en Word y PDF. */
export function leerLogoAliados(): Promise<LogoAliados | null> {
  return leerLogoPng(RUTA_LOGO_ALIADOS, "Aliados Oxi");
}

/** Lee una sola vez el logo de la Sociedad de Mejoras de Pereira (ProRisaralda). */
export function leerLogoSmp(): Promise<LogoAliados | null> {
  return leerLogoPng(RUTA_LOGO_SMP, "Sociedad de Mejoras de Pereira");
}

/** Los logos institucionales que van siempre juntos en el membrete: Aliados Oxi y SMP ProRisaralda. */
export async function leerLogosInstitucionales(): Promise<LogoAliados[]> {
  const [aliados, smp] = await Promise.all([leerLogoAliados(), leerLogoSmp()]);
  return [aliados, smp].filter((logo): logo is LogoAliados => logo !== null);
}
