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
export const COOKIE_TOKEN_DRIVE = "hugo_drive_oauth";
export const COOKIE_ESTADO_DRIVE = "hugo_drive_oauth_state";

const tokenGoogleSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().positive(),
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

export function urlAutorizacionDrive(origin: string, state: string): string {
  const { clientId, redirectUri } = configOAuthDrive(origin);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "online",
    // Sin `consent`: el token dura una hora y no hace falta repetir el consentimiento al reconectar.
    prompt: "select_account",
    scope: ALCANCE_PICKER_DRIVE,
    state,
  });
  return `${URL_AUTH}?${params.toString()}`;
}

export async function canjearCodigoDrive(code: string, origin: string): Promise<{ accessToken: string; expiresIn: number }> {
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
  return { accessToken: datos.access_token, expiresIn: datos.expires_in };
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

export type ResultadoCompartirDrive = "compartida" | "sin_permiso" | "token_invalido";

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
  if (res.status !== 403 && res.status !== 404) {
    const detalle = await res.text().catch(() => "");
    console.error(`google-drive-oauth: permissions.create respondió ${res.status}:`, detalle.slice(0, 300));
  }
  return "sin_permiso";
}

/**
 * Obtiene los metadatos de la carpeta con la cuenta de servicio. Si aún no
 * está compartida y el usuario tiene un token temporal del Picker, intenta
 * compartirla automáticamente como lector y reintenta la lectura.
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
    if (resultado !== "compartida") throw err;

    try {
      return await obtenerCarpeta(carpetaId);
    } catch (reintentoErr) {
      if (!(reintentoErr instanceof ErrorDrive) || !reintentoErr.sinAcceso) throw reintentoErr;
      // Google Drive a veces tarda unos cientos de milisegundos en propagar un permiso recién creado.
      await new Promise((r) => setTimeout(r, 800));
      return await obtenerCarpeta(carpetaId);
    }
  }
}

/** Respuesta HTML mínima para cerrar el popup de OAuth y avisar a la ventana principal. */
export function respuestaPopupDrive(exito: boolean, status = 200): Response {
  const tipo = exito ? "GOOGLE_DRIVE_AUTH_SUCCESS" : "GOOGLE_DRIVE_AUTH_ERROR";
  const mensaje = exito
    ? "Google Drive conectado. Puedes cerrar esta ventana."
    : "No se pudo conectar con Google Drive. Cierra esta ventana e intenta de nuevo.";
  // Safari puede dejar window.opener en null si bloqueó y reabrió el popup:
  // BroadcastChannel avisa a la pestaña del mismo origen sin depender del opener.
  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <script>
      (function () {
        var mensaje = { type: "${tipo}" };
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
