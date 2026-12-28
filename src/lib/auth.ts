import "server-only";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import { env } from "@/env";
import { obtenerRolDeCorreo } from "@/lib/rol-de-correo";
import { type Acceso, resolverAcceso } from "@/lib/correos";
import { createClient } from "@/lib/supabase/server";

export type Usuario = {
  id: string;
  email: string;
  nombre: string;
  /** Puede editar los datos de referencia (catálogo de requisitos y biblioteca). */
  admin: boolean;
};

/**
 * Acceso del correo autenticado en Supabase Auth: toda cuenta con correo entra
 * (el alta es por invitación). `accesos` (`rol = "admin"`) y `ADMIN_EMAILS`
 * definen quién edita los datos de referencia.
 */
export async function accesoDeCorreo(email: string | undefined | null): Promise<Acceso> {
  const rol = email ? await obtenerRolDeCorreo(email) : null;
  return resolverAcceso(email, rol, {
    admins: env.adminEmails,
    produccion: env.NODE_ENV === "production",
  });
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
  // El token que recibe un cliente OAuth (Claude) solo sirve en el conector, de lectura. No abre la app.
  if (claims.client_id) redirect("/login");
  const acceso = await accesoDeCorreo(claims.email);
  if (!acceso.autorizado) redirect("/login?error=no_autorizado");

  const metadata = (claims.user_metadata ?? {}) as Record<string, unknown>;
  return {
    id: claims.sub,
    email: claims.email!,
    nombre: (metadata.full_name as string | undefined) ?? claims.email!,
    admin: acceso.admin,
  };
});
