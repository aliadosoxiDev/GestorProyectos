/**
 * ¿El correo está en una lista explícita? Función pura (sin env) para poder
 * probarla. Sin lista configurada solo se permite fuera de producción.
 */
export function correoPermitido(
  email: string | undefined | null,
  { correos, dominios, produccion }: { correos: string[]; dominios: string[]; produccion: boolean },
): boolean {
  if (!email) return false;
  const correo = email.trim().toLowerCase();
  const dominio = correo.split("@")[1] ?? "";
  if (correos.length === 0 && dominios.length === 0) return !produccion;
  return correos.includes(correo) || dominios.includes(dominio);
}

export type Acceso = { autorizado: boolean; admin: boolean };

/**
 * Acceso de un correo: el registro público está cerrado en Supabase Auth, así
 * que toda cuenta existente (invitada desde Supabase) puede entrar sin
 * repetirla en `.env` ni en `accesos`. La tabla `accesos` (`rol = "admin"`) y
 * `ADMIN_EMAILS` definen quién edita el catálogo y la biblioteca.
 */
export function resolverAcceso(
  email: string | undefined | null,
  rol: "miembro" | "admin" | null,
  {
    admins,
    produccion,
  }: { admins: string[]; produccion: boolean },
): Acceso {
  if (!email) return { autorizado: false, admin: false };
  return {
    autorizado: true,
    admin: rol === "admin" || correoPermitido(email, { correos: admins, dominios: [], produccion }),
  };
}
