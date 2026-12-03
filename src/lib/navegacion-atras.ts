/**
 * Reglas del botón "volver" de la app. Llevamos en `sessionStorage` el rastro
 * de rutas que se recorrieron en la pestaña: si hay una anterior, el botón
 * retrocede en el historial (y conserva el desplazamiento y el estado de esa
 * página). Si no la hay, por ejemplo al entrar con un enlace directo, va a la
 * ruta padre y nunca sale de la app.
 *
 * El módulo no importa nada a propósito, para poder probarlo sin navegador.
 */

export const CLAVE_RASTRO = "gestor-proyectos:rastro-navegacion:v1";

const MAXIMO_RASTRO = 20;

/** El tablero es la raíz: ahí no hay a dónde volver. */
export function mostrarVolver(ruta: string) {
  return ruta !== "/";
}

/** Destino cuando no hay ruta anterior en la pestaña: todas las vistas cuelgan del tablero. */
export const RUTA_PADRE = "/";

/** Agrega la ruta actual al rastro. Volver a una ruta ya visitada recorta lo que sigue. */
export function actualizarRastro(rastro: string[], ruta: string) {
  const seguro = rastro.filter(esRutaInterna);
  if (seguro.at(-1) === ruta) return seguro;
  const indice = seguro.lastIndexOf(ruta);
  if (indice >= 0) return seguro.slice(0, indice + 1);
  return [...seguro, ruta].slice(-MAXIMO_RASTRO);
}

/**
 * Saca del rastro la página que se reemplaza con `router.replace`: el
 * historial del navegador ya no la tiene, así que el botón tampoco debe
 * contarla. Solo quita la última entrada, que es la actual.
 */
export function olvidarRuta(rastro: string[], ruta: string) {
  return rastro.at(-1) === ruta ? rastro.slice(0, -1) : rastro;
}

/** Ruta a la que retrocedería el historial, o `null` si no hay una confiable. */
export function rutaAnterior(rastro: string[], ruta: string) {
  if (rastro.at(-1) !== ruta) return null;
  const candidata = rastro.at(-2);
  if (!candidata || candidata === ruta || !esRutaInterna(candidata)) return null;
  return candidata;
}

/** Lee el rastro guardado tolerando datos corruptos. */
export function leerRastro(guardado: string | null): string[] {
  try {
    const valor: unknown = guardado ? JSON.parse(guardado) : [];
    return Array.isArray(valor) && valor.every((r) => typeof r === "string") ? valor : [];
  } catch {
    return [];
  }
}

function esRutaInterna(ruta: string) {
  return ruta.startsWith("/") && !ruta.startsWith("//");
}
