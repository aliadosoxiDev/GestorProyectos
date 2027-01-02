import { enParalelo } from "@/lib/en-paralelo";
import { conversionDrive } from "../domain/drive";

/** Un archivo elegido en el selector de Google. */
export type ArchivoElegido = { id: string; name: string; mimeType: string; sizeBytes?: number | string };

/** La copia descargada de un archivo de Drive, con el id que tiene allá. */
export type ArchivoTraido = { driveId: string; archivo: File };

const API = "https://www.googleapis.com/drive/v3/files";
const DESCARGAS_SIMULTANEAS = 4;

/**
 * Descarga en el navegador los archivos elegidos en el selector, para subirlos
 * como si vinieran del computador. El permiso `drive.file` cubre cada archivo
 * elegido, así que no hay que compartir nada. Los de Google se exportan.
 */
export async function traerArchivosDrive(
  elegidos: readonly ArchivoElegido[],
  accessToken: string,
): Promise<{ archivos: ArchivoTraido[]; fallos: string[] }> {
  const fallos: string[] = [];
  const archivos = await enParalelo(elegidos, DESCARGAS_SIMULTANEAS, async (elegido) => {
    // Una barra en el nombre no es una subcarpeta: aquí no hay ruta.
    const ruta = elegido.name.replaceAll("/", "-");
    const tamano = Number(elegido.sizeBytes) || null;
    const conversion = conversionDrive({ ruta, mimeType: elegido.mimeType, tamano });
    if ("omitir" in conversion) {
      fallos.push(`${elegido.name}: ${conversion.omitir}`);
      return null;
    }
    const { nombre, mimeType, exportarComo } = conversion;
    const url = `${API}/${encodeURIComponent(elegido.id)}${
      exportarComo ? `/export?mimeType=${encodeURIComponent(exportarComo)}` : "?alt=media&supportsAllDrives=true"
    }`;
    try {
      const res = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
      if (res.ok) return { driveId: elegido.id, archivo: new File([await res.blob()], nombre, { type: mimeType }) };
      const detalle = await res.text().catch(() => "");
      fallos.push(
        `${elegido.name}: ${/exportSizeLimitExceeded/.test(detalle) ? "es muy grande para exportarlo desde Google" : "Google no dejó descargarlo"}`,
      );
    } catch {
      fallos.push(`${elegido.name}: se cortó la descarga`);
    }
    return null;
  });
  return { archivos: archivos.filter((a) => a !== null), fallos };
}
