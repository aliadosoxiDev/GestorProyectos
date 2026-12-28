/** Origen de relleno: solo sirve para saber si una ruta se sale del sitio. */
const BASE = "http://interno.invalid";

/**
 * Una ruta interna a la que se puede volver después de entrar, o "/" si no lo
 * es. Se resuelve como lo haría el navegador, que lee `/\otro.com` y
 * `//otro.com` como otro sitio.
 */
export function destinoInterno(ruta: unknown): string {
  if (typeof ruta !== "string" || !ruta.startsWith("/") || !URL.canParse(ruta, BASE)) return "/";
  const url = new URL(ruta, BASE);
  return url.origin === BASE ? `${url.pathname}${url.search}` : "/";
}
