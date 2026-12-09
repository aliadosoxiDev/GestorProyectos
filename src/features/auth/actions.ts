"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { accesoDeCorreo, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { aceptarInvitacionSchema, entrarSchema, nuevaContrasenaSchema, recuperarSchema /* , registroSchema */ } from "./schemas";
import type { EstadoAcceso } from "./types";

/**
 * Acceso con correo y contraseña (Supabase Auth). Son públicas por
 * naturaleza, salvo `cambiarContrasena` y `aceptarInvitacion`, que exigen la
 * sesión que abre el enlace de recuperación o de invitación. La lista de correos autorizados se revisa antes
 * de hablar con Supabase y otra vez en `requireUser`.
 */

const NO_AUTORIZADO = "Tu cuenta no está autorizada para usar esta herramienta.";

/** Mensajes para los códigos de error de Supabase Auth que el usuario puede corregir. */
function mensajeDeError(code: string | undefined): string {
  switch (code) {
    case "invalid_credentials":
      return "Correo o contraseña incorrectos.";
    case "email_not_confirmed":
      return "Confirma tu correo con el enlace que te enviamos antes de entrar.";
    case "user_already_exists":
    case "email_exists":
      return "Ya existe una cuenta con ese correo. Inicia sesión o recupera tu contraseña.";
    case "weak_password":
      return "La contraseña es muy débil. Usa una más larga o variada.";
    case "same_password":
      return "La nueva contraseña debe ser distinta de la anterior.";
    case "over_email_send_rate_limit":
    case "over_request_rate_limit":
      return "Demasiados intentos. Espera unos minutos e intenta de nuevo.";
    default:
      return "No se pudo completar la operación. Intenta de nuevo.";
  }
}

/** Origen de la app para los enlaces de los correos (las Server Actions siempre envían Origin). */
async function origen() {
  const h = await headers();
  return h.get("origin") ?? `https://${h.get("host")}`;
}

export async function entrar(_prev: EstadoAcceso, formData: FormData): Promise<EstadoAcceso> {
  const parsed = entrarSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };
  const { correo, contrasena } = parsed.data;
  if (!(await accesoDeCorreo(correo)).autorizado) return { mensaje: NO_AUTORIZADO };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: contrasena });
  if (error) return { mensaje: mensajeDeError(error.code) };

  redirect("/");
}

/* Registro público deshabilitado (app interna). Para reactivarlo, restaurar `registroSchema` arriba y descomentar esta acción.
export async function registrarse(_prev: EstadoAcceso, formData: FormData): Promise<EstadoAcceso> {
  const parsed = registroSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };
  const { nombre, correo, contrasena } = parsed.data;
  if (!(await accesoDeCorreo(correo)).autorizado) return { mensaje: NO_AUTORIZADO };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: correo,
    password: contrasena,
    options: {
      data: { full_name: nombre },
      emailRedirectTo: `${await origen()}/auth/callback`,
    },
  });
  if (error) return { mensaje: mensajeDeError(error.code) };

  // Con confirmación de correo desactivada (Supabase local) la sesión ya existe.
  if (data.session) redirect("/");
  return { exito: `Te enviamos un enlace a ${correo} para confirmar tu cuenta.` };
}
*/

export async function recuperarContrasena(_prev: EstadoAcceso, formData: FormData): Promise<EstadoAcceso> {
  const parsed = recuperarSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };
  const { correo } = parsed.data;
  const exito = `Si ${correo} tiene una cuenta, recibirá un enlace para crear una nueva contraseña.`;
  // Misma respuesta para correos no autorizados: no revela quién tiene acceso.
  if (!(await accesoDeCorreo(correo)).autorizado) return { exito };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(correo, {
    redirectTo: `${await origen()}/auth/callback?next=/login/nueva-contrasena`,
  });
  if (error?.code?.startsWith("over_")) return { mensaje: mensajeDeError(error.code) };
  return { exito };
}

export async function cambiarContrasena(_prev: EstadoAcceso, formData: FormData): Promise<EstadoAcceso> {
  await requireUser();
  const parsed = nuevaContrasenaSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.contrasena });
  if (error) return { mensaje: mensajeDeError(error.code) };

  redirect("/");
}

/** Cierra la invitación: la persona elige su nombre y su contraseña y entra. */
export async function aceptarInvitacion(_prev: EstadoAcceso, formData: FormData): Promise<EstadoAcceso> {
  await requireUser();
  const parsed = aceptarInvitacionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errores: z.flattenError(parsed.error).fieldErrors };
  const { nombre, contrasena } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: contrasena, data: { full_name: nombre } });
  if (error) return { mensaje: mensajeDeError(error.code) };

  redirect("/");
}
