import "server-only";
import {
  type AuthInfo,
  getOAuthProtectedResourceMetadataUrl,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
} from "@modelcontextprotocol/server";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/env";
import { accesoDeCorreo } from "@/lib/auth";

/** La dirección del servidor MCP. Es la que se escribe en Claude y la que va en el descubrimiento. */
export const urlDelConector = (req: Request) => new URL("/api/mcp", req.url);

/** RFC 9728: le dice a Claude que las cuentas las maneja Supabase Auth. */
export function metadatosDelRecurso(req: Request) {
  return {
    resource: urlDelConector(req).href,
    resource_name: "Hugo, de Aliados Oxi",
    authorization_servers: [`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`],
    scopes_supported: ["email"],
    bearer_methods_supported: ["header"],
  };
}

const invalido = (motivo: string) => new OAuthError(OAuthErrorCode.InvalidToken, motivo);

/**
 * Valida el token de una llamada. Además de la firma y la expiración, exige que
 * lo haya recibido un cliente de `MCP_CLIENTES`: la sesión normal de la app no
 * sirve aquí. `getUser` pregunta a Supabase si la sesión sigue viva, así que
 * desconectar Claude o borrar la cuenta corta el acceso en la llamada siguiente.
 */
export async function verificarToken(token: string): Promise<AuthInfo> {
  const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.auth.getClaims(token).catch(() => ({ data: null, error: true }));
  const claims = data?.claims;
  if (error || !claims?.sub) throw invalido("El token no es válido o expiró.");

  const clientId = claims.client_id;
  if (typeof clientId !== "string" || !env.mcpClientes.includes(clientId.toLowerCase())) {
    throw invalido("El token no es de un cliente autorizado.");
  }

  const { data: sesion, error: sinSesion } = await supabase.auth.getUser(token);
  if (sinSesion || sesion.user.id !== claims.sub) throw invalido("La conexión se revocó.");
  if (!(await accesoDeCorreo(sesion.user.email)).autorizado) throw invalido("La cuenta no está autorizada.");

  const metadata = (sesion.user.user_metadata ?? {}) as Record<string, unknown>;
  const usuarioNombre = (metadata.full_name as string | undefined) || sesion.user.email || "Usuario";

  return { token, clientId, scopes: [], expiresAt: claims.exp, extra: { usuarioId: claims.sub, usuarioNombre } };
}

/** Quién llama, o la respuesta 401 que le dice a Claude dónde autorizarse. */
export function autenticar(req: Request): Promise<AuthInfo | Response> {
  return requireBearerAuth({
    verifier: { verifyAccessToken: verificarToken },
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(urlDelConector(req)),
  })(req);
}
