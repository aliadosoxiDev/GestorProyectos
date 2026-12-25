const formatoPesos = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

/** Una cantidad en pesos escrita sin separadores. Cuatro dígitos pueden ser un año. */
const SIN_SEPARADORES = /(?:\$\s*)?(?<![\d.,])\d{5,}(?:[.,]\d{1,2})?(?![.,]?\d)/g;

/**
 * El rango del costo como se muestra. El modelo lo escribe libre: «$5.000 a
 * $8.000 millones» queda igual, y «2007429998 - 2809864392» pasa a pesos con puntos.
 */
export function textoRangoCosto(rango: string): string {
  return rango
    .replace(SIN_SEPARADORES, (n) => `$${formatoPesos.format(Number(n.replace(/[$\s]/g, "").replace(",", ".")))}`)
    .replace(/(\d)\s*[-\u2013]\s*(?=\$)/g, "$1 a ");
}
