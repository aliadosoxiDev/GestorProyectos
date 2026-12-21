import "server-only";
import { readFile } from "node:fs/promises";
import type { DocumentoExpediente } from "@/db/expediente";
import { RUTA_LOGO_ALIADOS } from "@/lib/documentos/logo-aliados";
import { descargarDocumento } from "@/lib/storage";
import { dimensionesImagen, logosDelExpediente, type LogoDocx } from "@/lib/documentos/imagenes";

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
  const aliados = await readFile(RUTA_LOGO_ALIADOS)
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
