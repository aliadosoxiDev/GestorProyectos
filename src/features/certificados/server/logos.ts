import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { DocumentoExpediente } from "@/db/expediente";
import { descargarDocumento } from "@/lib/storage";
import { dimensionesImagen, logosDelExpediente, type LogoDocx } from "../domain/logos";

/**
 * El logo de Aliados viene con la app. Se lee del disco: `next.config.ts` lo
 * incluye en la función de Inngest con `outputFileTracingIncludes`.
 */
const RUTA_ALIADOS = path.join(process.cwd(), "src/features/certificados/server/logos/aliados.png");

function logo(nombre: string, bytes: Uint8Array): LogoDocx | null {
  const dimensiones = dimensionesImagen(bytes);
  return dimensiones ? { nombre, bytes, ...dimensiones } : null;
}

/**
 * Los logos del encabezado de una solicitud de cotización: el de Aliados y
 * los de sus socios en la unión temporal que estén en el expediente. Lo que
 * no se pudo leer se anota en pendientes y el Word sale sin ese logo.
 */
export async function logosDelEstructurador(documentos: readonly DocumentoExpediente[], pendientes: string[]): Promise<LogoDocx[]> {
  const logos: LogoDocx[] = [];
  const aliados = await readFile(RUTA_ALIADOS)
    .then((b) => logo("Aliados", new Uint8Array(b)))
    .catch(() => null);
  if (aliados) logos.push(aliados);
  else pendientes.push("Falta el logo de Aliados en el encabezado. Agrégalo antes de enviar.");

  for (const d of logosDelExpediente(documentos)) {
    const socio = await descargarDocumento(d.storagePath)
      .then((b) => logo(d.nombre.replace(/\.[^.]+$/, ""), b))
      .catch(() => null);
    if (socio) logos.push(socio);
    else pendientes.push(`No se pudo poner el logo ${d.nombre} en el encabezado.`);
  }
  return logos;
}
