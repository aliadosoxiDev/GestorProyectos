import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/env";
import { createClient } from "@/lib/supabase/server";

export type Usuario = { id: string; email: string; nombre: string };

/** ¿El correo está autorizado para usar la app interna? */
export function correoAutorizado(email: string | undefined | null): boolean {
  if (!email) return false;
  const correo = email.toLowerCase();
  const dominio = correo.split("@")[1] ?? "";
  if (env.allowedEmails.length === 0 && env.allowedEmailDomains.length === 0) {
    // Sin lista configurada solo se permite en desarrollo.
    return env.NODE_ENV !== "production";
  }
  return env.allowedEmails.includes(correo) || env.allowedEmailDomains.includes(dominio);
}

/**
 * Data Access Layer: devuelve el usuario autenticado y autorizado o redirige.
 * Usar en cada Server Component, Server Action y Route Handler que toque datos.
 * `getClaims` valida el JWT (firma y expiración), a diferencia de `getSession`.
 */
export const requireUser = cache(async (): Promise<Usuario> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub) redirect("/login");
  if (!correoAutorizado(claims.email)) redirect("/login?error=no_autorizado");

  const metadata = (claims.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: claims.sub,
    email: claims.email!,
    nombre: (metadata.full_name as string | undefined) ?? claims.email!,
  };
});
