import "server-only";
import { createSign } from "node:crypto";
import { z } from "zod";
import { env } from "@/env";
import { TIPO_CARPETA, type ArchivoEnDrive } from "../domain/drive";

/**
 * Cliente mínimo de la API de Google Drive (v3) con la cuenta de servicio del
 * gestor, en solo lectura. Para vincular una carpeta, el equipo la comparte
 * con el correo de la cuenta: no hay OAuth por usuario ni tokens que venzan.
 * La autenticación es el flujo JWT de cuentas de servicio, firmado aquí para
 * no cargar el SDK completo de Google por cuatro llamadas.
 */

const ALCANCE = "https://www.googleapis.com/auth/drive.readonly";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/drive/v3";
/** Tope de archivos por carpeta: una carpeta equivocada (todo un Drive compartido) no debe recorrerse entera. */
export const MAX_ARCHIVOS_CARPETA = 5_000;

const credencialesSchema = z.object({ client_email: z.email(), private_key: z.string().min(1) });

/** Drive respondió con un error. `sinAcceso` si la carpeta no existe o la cuenta no la ve. */
export class ErrorDrive extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
  ) {
    super(mensaje);
    this.name = "ErrorDrive";
  }

  get sinAcceso() {
    return this.status === 403 || this.status === 404;
  }
}

function credenciales() {
  if (!env.GOOGLE_DRIVE_CREDENCIALES) return null;
  return credencialesSchema.parse(JSON.parse(env.GOOGLE_DRIVE_CREDENCIALES));
}

/** Correo con el que el equipo comparte las carpetas, o null si Drive no está configurado. */
export function correoCuentaServicio(): string | null {
  try {
    return credenciales()?.client_email ?? null;
  } catch (err) {
    console.error("google-drive: GOOGLE_DRIVE_CREDENCIALES no es el JSON de una cuenta de servicio:", err);
    return null;
  }
}

const base64url = (valor: string | Buffer) => Buffer.from(valor).toString("base64url");

let token: { valor: string; vence: number } | null = null;

/** Token de acceso de la cuenta de servicio. Se reutiliza hasta un minuto antes de vencer. */
async function tokenDeAcceso(): Promise<string> {
  if (token && token.vence > Date.now() + 60_000) return token.valor;
  const cuenta = credenciales();
  if (!cuenta) throw new Error("Google Drive no está configurado: falta GOOGLE_DRIVE_CREDENCIALES");

  const ahora = Math.floor(Date.now() / 1000);
  const cuerpo = `${base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64url(
    JSON.stringify({ iss: cuenta.client_email, scope: ALCANCE, aud: URL_TOKEN, iat: ahora, exp: ahora + 3600 }),
  )}`;
  const firma = createSign("RSA-SHA256").update(cuerpo).sign(cuenta.private_key);
  const res = await fetch(URL_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${cuerpo}.${base64url(firma)}` }),
  });
  if (!res.ok) throw new ErrorDrive(`Google rechazó la cuenta de servicio (${res.status}): ${await res.text()}`, 401);
  const datos = z.object({ access_token: z.string(), expires_in: z.number() }).parse(await res.json());
  token = { valor: datos.access_token, vence: Date.now() + datos.expires_in * 1000 };
  return token.valor;
}

/** GET a la API de Drive. Admite unidades compartidas, salvo la exportación, que no recibe ese parámetro. */
async function pedir(ruta: string, parametros: Record<string, string> = {}, { compartidas = true } = {}): Promise<Response> {
  const url = new URL(`${API}${ruta}`);
  for (const [k, v] of Object.entries({ ...(compartidas ? { supportsAllDrives: "true" } : {}), ...parametros })) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { authorization: `Bearer ${await tokenDeAcceso()}` } });
  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    const motivo = /exportSizeLimitExceeded/.test(detalle) ? "El archivo es muy grande para exportarlo desde Google" : detalle.slice(0, 300);
    throw new ErrorDrive(`Drive respondió ${res.status}: ${motivo}`, res.status);
  }
  return res;
}

const metadatosSchema = z.object({ id: z.string(), name: z.string(), mimeType: z.string() });

/** Nombre de la carpeta, o error si no existe, no es una carpeta o la cuenta no la ve. */
export async function obtenerCarpeta(carpetaId: string): Promise<{ id: string; nombre: string }> {
  const datos = metadatosSchema.parse(await (await pedir(`/files/${carpetaId}`, { fields: "id,name,mimeType" })).json());
  if (datos.mimeType !== TIPO_CARPETA) throw new ErrorDrive("El enlace no es de una carpeta", 400);
  return { id: datos.id, nombre: datos.name };
}

const listaSchema = z.object({
  nextPageToken: z.string().optional(),
  files: z.array(
    metadatosSchema.extend({
      version: z.string().optional(),
      md5Checksum: z.string().optional(),
      size: z.string().optional(),
    }),
  ),
});

/**
 * Todos los archivos de la carpeta y sus subcarpetas, solo metadatos, sin los
 * de la papelera. Los accesos directos no se siguen.
 */
export async function listarArchivosCarpeta(carpetaId: string): Promise<ArchivoEnDrive[]> {
  const archivos: ArchivoEnDrive[] = [];
  const pendientes: { id: string; ruta: string }[] = [{ id: carpetaId, ruta: "" }];
  const visitadas = new Set<string>();

  while (pendientes.length > 0) {
    const carpeta = pendientes.shift()!;
    if (visitadas.has(carpeta.id)) continue;
    visitadas.add(carpeta.id);
    let pagina: string | undefined;
    do {
      const datos = listaSchema.parse(
        await (
          await pedir("/files", {
            q: `'${carpeta.id}' in parents and trashed = false`,
            fields: "nextPageToken,files(id,name,mimeType,version,md5Checksum,size)",
            pageSize: "1000",
            includeItemsFromAllDrives: "true",
            ...(pagina ? { pageToken: pagina } : {}),
          })
        ).json(),
      );
      for (const f of datos.files) {
        // En Drive un nombre puede llevar `/`: dentro de la ruta se cambia para no inventar subcarpetas.
        const ruta = `${carpeta.ruta}${f.name.replaceAll("/", "-")}`;
        if (f.mimeType === TIPO_CARPETA) pendientes.push({ id: f.id, ruta: `${ruta}/` });
        else if (f.mimeType !== "application/vnd.google-apps.shortcut") {
          archivos.push({ id: f.id, ruta, mimeType: f.mimeType, version: f.version ?? "0", md5: f.md5Checksum ?? null, tamano: f.size ? Number(f.size) : null });
        }
      }
      if (archivos.length > MAX_ARCHIVOS_CARPETA) {
        throw new ErrorDrive(`La carpeta tiene más de ${MAX_ARCHIVOS_CARPETA} archivos. Vincula la carpeta del proyecto, no una superior.`, 400);
      }
      pagina = datos.nextPageToken;
    } while (pagina);
  }
  return archivos;
}

/** Contenido de un archivo: el binario, o la exportación si es un archivo de Google. */
export async function descargarArchivoDrive(archivoId: string, exportarComo: string | null): Promise<Uint8Array> {
  const res = exportarComo
    ? await pedir(`/files/${archivoId}/export`, { mimeType: exportarComo }, { compartidas: false })
    : await pedir(`/files/${archivoId}`, { alt: "media" });
  return new Uint8Array(await res.arrayBuffer());
}
