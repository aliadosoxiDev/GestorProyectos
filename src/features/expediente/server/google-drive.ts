import "server-only";
import { createSign } from "node:crypto";
import { z } from "zod";
import { env } from "@/env";
import { enParalelo } from "@/lib/en-paralelo";
import { TIPO_ACCESO_DIRECTO, TIPO_CARPETA, type ArchivoEnDrive } from "../domain/drive";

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

const CUOTA = /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/i;
/** Esperas antes de cada reintento. */
const ESPERAS_REINTENTO_MS = [500, 1_500, 4_000];

/** Drive respondió con un error. `sinAcceso` si la carpeta no existe o la cuenta no la ve. */
export class ErrorDrive extends Error {
  constructor(
    mensaje: string,
    readonly status: number,
  ) {
    super(mensaje);
    this.name = "ErrorDrive";
  }

  /** Google también responde 403 cuando se supera la cuota: eso es pasajero, no falta de permiso. */
  get sinAcceso() {
    return (this.status === 403 && !CUOTA.test(this.message)) || this.status === 404;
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
  for (let intento = 0; ; intento++) {
    const espera = ESPERAS_REINTENTO_MS[intento];
    let res: Response;
    try {
      res = await fetch(url, { headers: { authorization: `Bearer ${await tokenDeAcceso()}` } });
    } catch (err) {
      // La red falló (`fetch` lanza TypeError). Un rechazo de la cuenta de servicio no se arregla reintentando.
      if (!(err instanceof TypeError) || espera === undefined) throw err;
      await new Promise((r) => setTimeout(r, espera));
      continue;
    }
    if (res.ok) return res;
    const detalle = await res.text().catch(() => "");
    const pasajero = res.status === 429 || res.status >= 500 || (res.status === 403 && CUOTA.test(detalle));
    if (pasajero && espera !== undefined) {
      await new Promise((r) => setTimeout(r, espera));
      continue;
    }
    const motivo = /exportSizeLimitExceeded/.test(detalle)
      ? "El archivo es muy grande para exportarlo desde Google"
      : `${detalle.match(CUOTA)?.[0] ?? ""} ${detalle.slice(0, 300)}`.trim();
    throw new ErrorDrive(`Drive respondió ${res.status}: ${motivo}`, res.status);
  }
}

const metadatosSchema = z.object({ id: z.string(), name: z.string(), mimeType: z.string(), trashed: z.boolean().optional() });

/** Nombre de la carpeta, o error si no existe, no es una carpeta o la cuenta no la ve. */
export async function obtenerCarpeta(carpetaId: string): Promise<{ id: string; nombre: string }> {
  const datos = metadatosSchema.parse(await (await pedir(`/files/${carpetaId}`, { fields: "id,name,mimeType,trashed" })).json());
  if (datos.trashed) throw new ErrorDrive("La carpeta está en la papelera de Drive", 404);
  if (datos.mimeType !== TIPO_CARPETA) throw new ErrorDrive("El enlace no es de una carpeta", 400);
  return { id: datos.id, nombre: datos.name };
}

const archivoSchema = metadatosSchema.extend({
  version: z.string().optional(),
  md5Checksum: z.string().optional(),
  size: z.string().optional(),
  shortcutDetails: z.object({ targetId: z.string().optional(), targetMimeType: z.string().optional() }).optional(),
});
const CAMPOS_ARCHIVO = "id,name,mimeType,version,md5Checksum,size";

const listaSchema = z.object({ nextPageToken: z.string().optional(), files: z.array(archivoSchema) });

const CARPETAS_SIMULTANEAS = 8;

type EnLista = z.infer<typeof archivoSchema>;

/** Lo que hay directamente en la carpeta. */
async function contenidoDe(carpetaId: string): Promise<EnLista[]> {
  const archivos: EnLista[] = [];
  let pagina: string | undefined;
  do {
    const datos = listaSchema.parse(
      await (
        await pedir("/files", {
          q: `'${carpetaId}' in parents and trashed = false`,
          fields: `nextPageToken,files(${CAMPOS_ARCHIVO},shortcutDetails(targetId,targetMimeType))`,
          pageSize: "1000",
          includeItemsFromAllDrives: "true",
          ...(pagina ? { pageToken: pagina } : {}),
        })
      ).json(),
    );
    archivos.push(...datos.files);
    pagina = datos.nextPageToken;
  } while (pagina);
  return archivos;
}

/** En Drive un nombre puede llevar `/`: dentro de la ruta se cambia para no inventar subcarpetas. */
const enRuta = (nombre: string) => nombre.replaceAll("/", "-");

const comoArchivo = (f: EnLista, ruta: string): ArchivoEnDrive => ({
  id: f.id,
  ruta,
  mimeType: f.mimeType,
  version: f.version ?? "0",
  md5: f.md5Checksum ?? null,
  tamano: f.size ? Number(f.size) : null,
});

/**
 * El archivo al que apunta un acceso directo, en la carpeta donde está el
 * acceso y con el id del original, para notar sus cambios. Si no se puede
 * copiar vuelve con el motivo: quien lo puso cree que Hugo lo lee.
 */
async function seguirAccesoDirecto(acceso: EnLista, carpeta: string): Promise<ArchivoEnDrive> {
  const sinCopiar = (omitir: string) => ({ ...comoArchivo(acceso, `${carpeta}${enRuta(acceso.name)}`), omitir });
  const { targetId, targetMimeType } = acceso.shortcutDetails ?? {};
  if (targetMimeType === TIPO_CARPETA) return sinCopiar("Es un acceso directo a una carpeta. Mueve o copia aquí la carpeta original");
  const sinDestino = "Es un acceso directo a un archivo que Hugo no puede ver. Comparte el original o pon aquí una copia";
  if (!targetId) return sinCopiar(sinDestino);
  try {
    const destino = archivoSchema.parse(await (await pedir(`/files/${targetId}`, { fields: `${CAMPOS_ARCHIVO},trashed` })).json());
    if (destino.trashed) return sinCopiar("Es un acceso directo a un archivo que está en la papelera de Drive");
    return comoArchivo(destino, `${carpeta}${enRuta(destino.name)}`);
  } catch (err) {
    if (err instanceof ErrorDrive && err.sinAcceso) return sinCopiar(sinDestino);
    throw err;
  }
}

/**
 * Todos los archivos de la carpeta y sus subcarpetas, solo metadatos, sin los
 * de la papelera. Los accesos directos a archivos se siguen (`seguirAccesoDirecto`). Recorre nivel por nivel
 * con varias carpetas a la vez: una real tenía más de 400 y de una en una
 * tardaba más de un minuto. No juntar carpetas en una consulta con `or`: en esa
 * carpeta Drive devolvió 5 archivos de 476, sin error.
 *
 * Al final comprueba que la carpeta se siga viendo. Si la cuenta perdió el
 * acceso, Drive no falla al listar: responde 200 con la lista vacía, igual que
 * si hubieran borrado todo. Lanza `sinAcceso` en ese caso.
 */
export async function listarArchivosCarpeta(carpetaId: string): Promise<ArchivoEnDrive[]> {
  const archivos: ArchivoEnDrive[] = [];
  const accesos: { acceso: EnLista; carpeta: string }[] = [];
  const visitadas = new Set([carpetaId]);
  let nivel = [{ id: carpetaId, ruta: "" }];

  while (nivel.length > 0) {
    const siguiente: typeof nivel = [];
    const contenidos = await enParalelo(nivel, CARPETAS_SIMULTANEAS, async (carpeta) => ({ carpeta, contenido: await contenidoDe(carpeta.id) }));
    for (const { carpeta, contenido } of contenidos) {
      for (const f of contenido) {
        const ruta = `${carpeta.ruta}${enRuta(f.name)}`;
        if (f.mimeType === TIPO_CARPETA) {
          if (visitadas.has(f.id)) continue;
          visitadas.add(f.id);
          siguiente.push({ id: f.id, ruta: `${ruta}/` });
        } else if (f.mimeType === TIPO_ACCESO_DIRECTO) {
          accesos.push({ acceso: f, carpeta: carpeta.ruta });
        } else {
          archivos.push(comoArchivo(f, ruta));
        }
      }
    }
    if (archivos.length + accesos.length > MAX_ARCHIVOS_CARPETA) {
      throw new ErrorDrive(`La carpeta tiene más de ${MAX_ARCHIVOS_CARPETA} archivos. Vincula la carpeta del proyecto, no una superior.`, 400);
    }
    nivel = siguiente;
  }
  // Al final: si el original también está en la carpeta, o ya lo trajo otro acceso directo, no se repite.
  const vistos = new Set(archivos.map((a) => a.id));
  for (const destino of await enParalelo(accesos, CARPETAS_SIMULTANEAS, ({ acceso, carpeta }) => seguirAccesoDirecto(acceso, carpeta))) {
    if (vistos.has(destino.id)) continue;
    vistos.add(destino.id);
    archivos.push(destino);
  }
  // Después de listar, para notar también un acceso que se quitó a mitad del recorrido.
  await obtenerCarpeta(carpetaId);
  return archivos;
}

/** Contenido de un archivo: el binario, o la exportación si es un archivo de Google. */
export async function descargarArchivoDrive(archivoId: string, exportarComo: string | null): Promise<Uint8Array> {
  const res = exportarComo
    ? await pedir(`/files/${archivoId}/export`, { mimeType: exportarComo }, { compartidas: false })
    : await pedir(`/files/${archivoId}`, { alt: "media" });
  return new Uint8Array(await res.arrayBuffer());
}
