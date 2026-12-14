/** URL comparable: sin fragmento ni barra final, con el dominio en minúscula. */
export function claveUrl(texto: string): string | null {
  try {
    const url = new URL(texto.trim());
    url.hash = "";
    return url.href.replace(/\/$/, "");
  } catch {
    return null;
  }
}
