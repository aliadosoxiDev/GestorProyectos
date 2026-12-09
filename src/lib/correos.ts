/**
 * ¿El correo puede usar la app? Función pura (sin env) para poder probarla.
 * Sin lista configurada solo se permite fuera de producción.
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
 * Acceso de un correo combinando la tabla `accesos` (`rol`, null si no está)
 * con las listas de entorno, que quedan como respaldo: basta con que una de
 * las dos lo permita.
 */
export function resolverAcceso(
  email: string | undefined | null,
  rol: "miembro" | "admin" | null,
  {
    correos,
    dominios,
    admins,
    produccion,
  }: { correos: string[]; dominios: string[]; admins: string[]; produccion: boolean },
): Acceso {
  if (!email) return { autorizado: false, admin: false };
  return {
    autorizado: rol !== null || correoPermitido(email, { correos, dominios, produccion }),
    admin: rol === "admin" || correoPermitido(email, { correos: admins, dominios: [], produccion }),
  };
}
