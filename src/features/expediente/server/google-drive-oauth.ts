import "server-only";
import { cookies } from "next/headers";
import { z } from "zod";
import { env } from "@/env";
import { CANAL_AUTH_DRIVE } from "../canal-drive";
import { correoCuentaServicio, ErrorDrive, obtenerCarpeta } from "./google-drive";

/**
 * OAuth temporal de Google Drive con alcance `drive.file` para abrir el Google
 * Picker y compartir la carpeta elegida con la cuenta de servicio del gestor.
 * No guarda refresh tokens: el acceso en segundo plano sigue siendo de la
 * cuenta de servicio.
 */

const URL_AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const URL_TOKEN = "https://oauth2.googleapis.com/token";
const API_DRIVE = "https://www.googleapis.com/drive/v3";

export const ALCANCE_PICKER_DRIVE = "https://www.googleapis.com/auth/drive.file";
/**
 * Alcance completo, solo para "Dar acceso a Hugo": es el único con el que Google deja compartir una
 * carpeta que ya tiene archivos. Su token se usa una vez en el servidor y nunca se guarda.
 */
export const ALCANCE_COMPARTIR_DRIVE = "https://www.googleapis.com/auth/drive";
export const COOKIE_TOKEN_DRIVE = "hugo_drive_oauth";
/** Correo de la última cuenta conectada: evita elegirla en cada acceso. */
export const COOKIE_CUENTA_DRIVE = "hugo_drive_cuenta";
export const COOKIE_ESTADO_DRIVE = "hugo_drive_oauth_state";

const tokenGoogleSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});

const cookieTokenSchema = z.object({
  accessToken: z.string().min(1),
  venceEn: z.number(),
  /** Usuario del gestor que conectó Drive: la cookie no sirve a otro que entre en el mismo navegador. */
  usuarioId: z.string().min(1),
});

export type TokenCookieDrive = z.infer<typeof cookieTokenSchema>;

/** True cuando el Picker de Google Drive tiene todas sus credenciales configuradas. */
export function pickerDriveDisponible(): boolean {
  return Boolean(
    env.GOOGLE_DRIVE_CLIENT_ID?.trim() &&
      env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() &&
      env.GOOGLE_PICKER_API_KEY?.trim(),
  );
}

export function configOAuthDrive(origin: string) {
  const clientId = env.GOOGLE_DRIVE_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_DRIVE_CLIENT_SECRET?.trim();
  const pickerApiKey = env.GOOGLE_PICKER_API_KEY?.trim();
  if (!clientId || !clientSecret || !pickerApiKey) {
    throw new Error("Faltan las credenciales de Google Drive Picker (GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_PICKER_API_KEY)");
  }
  const redirectUri = env.GOOGLE_DRIVE_REDIRECT_URI ?? `${origin}/api/google-drive/callback`;
  const appId = clientId.split("-")[0] ?? "";
  return { clientId, clientSecret, redirectUri, pickerApiKey, appId };
}

/** El `state` de OAuth. Para compartir lleva la carpeta: la cookie garantiza que no la cambiaron en el camino. */
export const crearEstadoDrive = (azar: string, carpetaId: string | null) => (carpetaId ? `${azar}.${carpetaId}` : azar);

/** La carpeta por compartir que lleva el `state`, o null si solo se está conectando el selector. */
export const carpetaDeEstado = (estado: string): string | null => estado.split(".")[1] ?? null;

/**
 * Con `cuenta`, Google entra directo con ella y solo pregunta si falta aceptar
 * el permiso. Sin ella, pide elegir una.
 */
export function urlAutorizacionDrive(origin: string, state: string, cuenta: string | null = null): string {
  const { clientId, redirectUri } = configOAuthDrive(origin);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "online",
    // Sin `consent`: el token dura una hora y no hace falta repetir el consentimiento al reconectar.
    ...(cuenta ? { login_hint: cuenta } : { prompt: "select_account" }),
    scope: carpetaDeEstado(state) ? ALCANCE_COMPARTIR_DRIVE : ALCANCE_PICKER_DRIVE,
    state,
  });
  return `${URL_AUTH}?${params.toString()}`;
}

export async function canjearCodigoDrive(code: string, origin: string): Promise<{ accessToken: string; expiresIn: number; alcances: string[] }> {
  const { clientId, clientSecret, redirectUri } = configOAuthDrive(origin);
  const res = await fetch(URL_TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => "");
    throw new Error(`Google rechazó el canje de código (${res.status}): ${detalle.slice(0, 300)}`);
  }
  const datos = tokenGoogleSchema.parse(await res.json());
  return { accessToken: datos.access_token, expiresIn: datos.expires_in, alcances: datos.scope?.split(" ") ?? [] };
}

/** Lee el token vigente de la cookie, o null si no existe, ya venció o lo conectó otro usuario. */
export async function leerTokenCookieDrive(usuarioId: string): Promise<{ accessToken: string; venceEn: number } | null> {
  const almacen = await cookies();
  const crudo = almacen.get(COOKIE_TOKEN_DRIVE)?.value;
  if (!crudo) return null;
  try {
    const datos = cookieTokenSchema.parse(JSON.parse(crudo));
    // Margen de 60 s para no entregar un token a punto de vencer.
    if (datos.venceEn <= Date.now() + 60_000 || datos.usuarioId !== usuarioId) return null;
    return { accessToken: datos.accessToken, venceEn: datos.venceEn };
  } catch {
    return null;
  }
}

export type ResultadoCompartirDrive =
  | "compartida"
  /** La cuenta conectada no puede compartir la carpeta (p. ej. solo es lectora). */
  | "sin_permiso"
  /** La cuenta conectada no ve la carpeta, o no la eligió en el selector: `drive.file` solo cubre lo elegido. */
  | "no_elegida"
  /**
   * La carpeta ya tiene archivos. Compartirla los comparte también, y `drive.file` no cubre
   * lo que hay dentro de la carpeta elegida: Google responde `appNotAuthorizedToChild`.
   */
  | "con_archivos"
  /** La organización de Google no deja compartir con cuentas de afuera. */
  | "politica"
  | "token_invalido"
  | "fallo";

const errorGoogleSchema = z.object({
  error: z.object({ errors: z.array(z.object({ reason: z.string() })).optional() }),
});

/** El código de motivo que da Google (`insufficientFilePermissions`, `notFound`…), o null si no viene. */
function motivoGoogle(detalle: string): string | null {
  try {
    return errorGoogleSchema.parse(JSON.parse(detalle)).error.errors?.[0]?.reason ?? null;
  } catch {
    return null;
  }
}

/** La carpeta no se pudo compartir sola: guarda por qué, para decírselo a quien la eligió. */
export class ErrorCompartirDrive extends ErrorDrive {
  constructor(readonly resultado: Exclude<ResultadoCompartirDrive, "compartida">) {
    super(`No se pudo compartir la carpeta con la cuenta de servicio: ${resultado}`, 403);
    this.name = "ErrorCompartirDrive";
  }
}

const EXPLICACION: Record<Exclude<ResultadoCompartirDrive, "compartida">, string> = {
  sin_permiso: "La cuenta de Google conectada no puede compartir esa carpeta.",
  no_elegida: "La cuenta de Google conectada no tiene acceso a esa carpeta. Elígela en Drive o cambia de cuenta.",
  con_archivos: "Google no permite que Hugo comparta por su cuenta una carpeta que ya tiene archivos.",
  politica: "Tu organización de Google no permite compartir esa carpeta con cuentas externas.",
  token_invalido: "La conexión con Google Drive venció. Elige la carpeta de nuevo.",
  fallo: "Google no dejó compartir la carpeta automáticamente.",
};

/** Qué decirle al equipo cuando el gestor no ve la carpeta. */
export function mensajeSinAcceso(err: ErrorDrive, correo: string): string {
  const motivo = err instanceof ErrorCompartirDrive ? EXPLICACION[err.resultado] : "El gestor no ve esa carpeta.";
  return `${motivo} Para usarla, compártela en Drive con ${correo} como lector e intenta de nuevo.`;
}

/**
 * Comparte la carpeta elegida en el Picker con la cuenta de servicio del gestor
 * como lector, usando el token temporal del usuario. No envía correo de aviso.
 */
export async function compartirCarpetaConCuentaServicio(
  carpetaId: string,
  accessToken: string,
): Promise<ResultadoCompartirDrive> {
  const correo = correoCuentaServicio();
  if (!correo) return "sin_permiso";

  const url = new URL(`${API_DRIVE}/files/${encodeURIComponent(carpetaId)}/permissions`);
  url.searchParams.set("supportsAllDrives", "true");
  url.searchParams.set("sendNotificationEmail", "false");

  const res = await fetch(url, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      type: "user",
      role: "reader",
      emailAddress: correo,
    }),
  });

  if (res.ok) return "compartida";
  if (res.status === 401) return "token_invalido";
  const detalle = await res.text().catch(() => "");
  const motivo = motivoGoogle(detalle);
  console.error(`google-drive-oauth: permissions.create respondió ${res.status} (${motivo ?? "sin motivo"}):`, detalle.slice(0, 300));
  if (res.status === 404 || motivo === "appNotAuthorizedToFile") return "no_elegida";
  if (motivo === "appNotAuthorizedToChild") return "con_archivos";
  if (motivo && /domain|policy|outside/i.test(motivo)) return "politica";
  if (motivo === "insufficientFilePermissions") return "sin_permiso";
  return "fallo";
}

/**
 * Obtiene los metadatos de la carpeta con la cuenta de servicio. Si aún no
 * está compartida y el usuario tiene un token temporal del Picker, intenta
 * compartirla automáticamente como lector y reintenta la lectura. Google solo
 * lo permite si la carpeta está vacía o la app ya tiene acceso a lo de adentro:
 * lo normal es que ya esté compartida, sola o por estar dentro de otra que lo está.
 */
export async function asegurarAccesoCarpetaDrive(
  carpetaId: string,
  usuarioId: string,
): Promise<{ id: string; nombre: string }> {
  try {
    return await obtenerCarpeta(carpetaId);
  } catch (err) {
    if (!(err instanceof ErrorDrive) || !err.sinAcceso) throw err;
    const token = await leerTokenCookieDrive(usuarioId);
    if (!token) throw err;

    const resultado = await compartirCarpetaConCuentaServicio(carpetaId, token.accessToken);
    if (resultado !== "compartida") throw new ErrorCompartirDrive(resultado);

    return await leerRecienCompartida(carpetaId);
  }
}

/** Lee una carpeta recién compartida: Google a veces tarda un momento en propagar el permiso. */
async function leerRecienCompartida(carpetaId: string): Promise<{ id: string; nombre: string }> {
  for (const espera of [800, 1_600]) {
    try {
      return await obtenerCarpeta(carpetaId);
    } catch (err) {
      if (!(err instanceof ErrorDrive) || !err.sinAcceso) throw err;
      await new Promise((r) => setTimeout(r, espera));
    }
  }
  return obtenerCarpeta(carpetaId);
}

/**
 * Comparte la carpeta con el permiso completo de la persona. El token se usa
 * aquí y se descarta. El permiso queda dado en su cuenta de Google, para no
 * pedirlo cada vez. Devuelve qué decirle si no se pudo.
 */
export async function compartirConPermisoCompleto(
  accessToken: string,
  alcances: string[],
  carpetaId: string,
): Promise<{ error: string } | null> {
  if (!alcances.includes(ALCANCE_COMPARTIR_DRIVE)) return { error: "Falta aceptar el permiso de Google Drive para compartir la carpeta." };
  const resultado = await compartirCarpetaConCuentaServicio(carpetaId, accessToken);
  if (resultado !== "compartida") return { error: EXPLICACION[resultado] };
  // Si aún no se ve, el intento de vincular que sigue lo dirá.
  await leerRecienCompartida(carpetaId).catch(() => undefined);
  return null;
}

/** El correo de la cuenta que se acaba de conectar, o null si Google no lo da: solo ahorra volver a elegirla. */
export async function correoDeCuentaDrive(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch(`${API_DRIVE}/about?fields=user(emailAddress)`, { headers: { authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return null;
    return z.object({ user: z.object({ emailAddress: z.email() }) }).parse(await res.json()).user.emailAddress;
  } catch {
    return null;
  }
}

const cookieCuentaSchema = z.object({ correo: z.email(), usuarioId: z.string().min(1) });

/** La última cuenta de Google que este usuario conectó en este navegador, o null. */
export async function leerCuentaDrive(usuarioId: string): Promise<string | null> {
  const crudo = (await cookies()).get(COOKIE_CUENTA_DRIVE)?.value;
  if (!crudo) return null;
  try {
    const datos = cookieCuentaSchema.parse(JSON.parse(crudo));
    return datos.usuarioId === usuarioId ? datos.correo : null;
  } catch {
    return null;
  }
}

/** Respuesta HTML mínima para cerrar el popup de OAuth y avisar a la ventana principal. */
export function respuestaPopupDrive(exito: boolean, status = 200, error?: string): Response {
  const tipo = exito ? "GOOGLE_DRIVE_AUTH_SUCCESS" : "GOOGLE_DRIVE_AUTH_ERROR";
  const mensaje = exito
    ? "Google Drive conectado. Puedes cerrar esta ventana."
    : `${error ?? "No se pudo conectar con Google Drive."} Cierra esta ventana e intenta de nuevo.`;
  // Safari puede dejar window.opener en null si bloqueó y reabrió el popup:
  // BroadcastChannel avisa a la pestaña del mismo origen sin depender del opener.
  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <script>
      (function () {
        var mensaje = ${JSON.stringify({ type: tipo, error })};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(mensaje, window.location.origin);
          }
        } catch (e) {}
        try {
          var canal = new BroadcastChannel("${CANAL_AUTH_DRIVE}");
          canal.postMessage(mensaje);
          canal.close();
        } catch (e) {}
        window.close();
      })();
    </script>
  </head>
  <body>${mensaje}</body>
</html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8" } });
}
