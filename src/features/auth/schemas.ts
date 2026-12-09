import { z } from "zod";

/** Debe coincidir con `minimum_password_length` de Supabase (supabase/config.toml y el panel). */
export const MIN_CONTRASENA = 8;

const correo = z.string().trim().toLowerCase().pipe(z.email("Correo inválido"));
const contrasenaNueva = z
  .string()
  .min(MIN_CONTRASENA, `Mínimo ${MIN_CONTRASENA} caracteres`)
  .max(72, "Máximo 72 caracteres");

export const entrarSchema = z.object({
  correo,
  contrasena: z.string().min(1, "Escribe tu contraseña"),
});

export const registroSchema = z
  .object({
    nombre: z.string().trim().min(2, "Mínimo 2 caracteres").max(120),
    correo,
    contrasena: contrasenaNueva,
    confirmacion: z.string(),
  })
  .refine((d) => d.contrasena === d.confirmacion, {
    path: ["confirmacion"],
    error: "Las contraseñas no coinciden",
  });

export const recuperarSchema = z.object({ correo });

export const nuevaContrasenaSchema = z
  .object({ contrasena: contrasenaNueva, confirmacion: z.string() })
  .refine((d) => d.contrasena === d.confirmacion, {
    path: ["confirmacion"],
    error: "Las contraseñas no coinciden",
  });

/** Al aceptar la invitación: el nombre que verá el equipo y la contraseña de la cuenta. */
export const aceptarInvitacionSchema = z
  .object({
    nombre: z.string().trim().min(2, "Mínimo 2 caracteres").max(120),
    contrasena: contrasenaNueva,
    confirmacion: z.string(),
  })
  .refine((d) => d.contrasena === d.confirmacion, {
    path: ["confirmacion"],
    error: "Las contraseñas no coinciden",
  });
