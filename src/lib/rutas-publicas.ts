/**
 * Rutas accesibles sin sesión. Es la única lista: toda página pública nueva se
 * agrega aquí y en ningún otro lado. La usa `proxy.ts` para decidir a quién
 * manda a /login.
 *
 * El módulo no importa nada a propósito, para que también pueda usarlo código
 * de cliente.
 */

/** Prefijos públicos: la ruta exacta y todo lo que cuelga de ella. */
const PREFIJOS_PUBLICOS = [
  // Inicio de sesión, recuperación, nueva contraseña y aceptar invitación.
  "/login",
  // Callback de OAuth y recuperación, canje de invitaciones y cierre de sesión.
  "/auth",
  // Conector de Claude: valida el token de cada llamada y responde 401, no una redirección.
  "/api/mcp",
  // Documentos de descubrimiento de OAuth. Hoy solo el del conector.
  "/.well-known",
];

export function esRutaPublica(pathname: string): boolean {
  return PREFIJOS_PUBLICOS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
