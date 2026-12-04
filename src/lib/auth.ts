import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/env";
import { correoPermitido } from "@/lib/correos";
import { createClient } from "@/lib/supabase/server";

export type Usuario = {
  id: string;
  email: string;
  nombre: string;
  /** Puede editar los datos de referencia (catálogo de requisitos). */
  admin: boolean;
};

/** ¿El correo está autorizado para usar la app interna? */
export function correoAutorizado(email: string | undefined | null): boolean {
  return correoPermitido(email, {
    correos: env.allowedEmails,
    dominios: env.allowedEmailDomains,
    produccion: env.NODE_ENV === "production",
  });
}

/** ¿El correo puede editar los datos de referencia? Misma regla que el acceso: sin lista, solo fuera de producción. */
export function correoAdmin(email: string | undefined | null): boolean {
  return correoPermitido(email, { correos: env.adminEmails, dominios: [], produccion: env.NODE_ENV === "production" });
}

/**
 * Data Access Layer: devuelve el usuario autenticado y autorizado o redirige.
 * Usar en cada Server Component, Server Action y Route Handler que toque datos.
 * `getClaims` valida el JWT (firma y expiración), a diferencia de `getSession`.
 */
export const requireUser = cache(async (): Promise<Usuario> => {
  // El cliente de Supabase lee Date.now() al construirse (initialize recupera la sesión)
  // y getClaims compara la expiración del JWT: sacar ambos de todo prerender.
  await io();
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
    admin: correoAdmin(claims.email),
  };
});
