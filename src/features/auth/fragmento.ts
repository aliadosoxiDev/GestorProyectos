/**
 * Lectura del fragmento de URL (`#...`) cuando Supabase Auth redirige con el
 * flujo implícito de las plantillas por defecto (`{{ .ConfirmationURL }}`).
 * Sin SMTP propio no se puede editar la plantilla de invitación en Supabase,
 * así que el enlace llega al navegador con `#access_token=...` o `#error=...`.
 */

export type FragmentoAuth =
  | { tipo: "ninguno" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "sesion"; accessToken: string; refreshToken: string; destino: string };

/** Mensaje cuando el enlace del correo venció o ya se usó. */
export const MENSAJE_ENLACE_VENCIDO = "El enlace expiró o ya se usó. Pide uno nuevo a quien administra el Gestor.";

const DESTINOS_POR_TIPO: Record<string, string> = {
  invite: "/login/aceptar-invitacion",
  recovery: "/login/nueva-contrasena",
};

export function leerFragmentoAuth(hash: string): FragmentoAuth {
  if (!hash || hash === "#") return { tipo: "ninguno" };
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);

  const error = params.get("error");
  const errorCode = params.get("error_code");
  if (error || errorCode) {
    if (errorCode === "otp_expired") {
      return { tipo: "error", mensaje: MENSAJE_ENLACE_VENCIDO };
    }
    return {
      tipo: "error",
      mensaje: "No se pudo validar el enlace del correo. Intenta de nuevo.",
    };
  }

  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (!accessToken || !refreshToken) return { tipo: "ninguno" };

  const tipo = params.get("type") ?? "";
  return {
    tipo: "sesion",
    accessToken,
    refreshToken,
    destino: DESTINOS_POR_TIPO[tipo] ?? "/",
  };
}
