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
