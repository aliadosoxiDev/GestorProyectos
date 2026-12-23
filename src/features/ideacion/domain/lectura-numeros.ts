/** Los dígitos de un número, sin separadores ni ceros a la izquierda. */
export const digitos = (numero: string) => numero.replace(/\D/g, "").replace(/^0+(?=\d)/, "");

/** Desde aquí un «,00» es formato de pesos. Por debajo, «7,0» es una medida y no se confunde con un 7 suelto. */
const DECIMALES_DE_ADORNO = 100;

function valor(entero: string, decimales = ""): string {
  const e = entero.replace(/^0+(?=\d)/, "");
  const d = decimales.replace(/0+$/, "");
  if (d) return `${e}.${d}`;
  return decimales && Number(e) < DECIMALES_DE_ADORNO ? `${e}.0` : e;
}

/** Un separador de miles, repetido o no, y después uno distinto para los decimales. */
const CON_MILES = /^(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d+))?$/;
const CON_DECIMALES = /^(\d+)[.,](\d+)$/;

/**
 * Los valores que puede tener un número escrito, como «6.1» o «14995». El
 * expediente mezcla formatos: «1,155» es mil ciento cincuenta y cinco en una
 * hoja y 1,155 en otra, así que da las dos lecturas. Comparar solo los dígitos
 * confundía el 6,1 % de una idea con el 61 de cualquier tabla. Lo que no es
 * una cantidad, como «10.08.2026», se compara por sus dígitos.
 */
export function lecturas(numero: string): string[] {
  const texto = numero.replace(/\s/g, "").replace(/'/g, ".");
  if (/^\d+$/.test(texto)) return [valor(texto)];
  const miles = CON_MILES.exec(texto);
  const decimal = CON_DECIMALES.exec(texto);
  const valores = [
    ...(miles && !texto.startsWith("0") ? [valor(miles[1].replace(/\D/g, ""), miles[3])] : []),
    // Sin recortar los ceros de «6.100»: leído como decimal sería el 6,1 de otra cosa.
    ...(decimal ? [miles && !texto.startsWith("0") ? `${decimal[1]}.${decimal[2]}` : valor(decimal[1], decimal[2])] : []),
  ];
  return valores.length ? valores : [`#${digitos(texto)}`];
}

/** Las lecturas de un número de un documento. Excel guarda un 6,1 % como 0.061. */
export function lecturasDeDocumento(numero: string): string[] {
  const propias = lecturas(numero);
  const fraccion = /^0[.,]\d{2,}$/.test(numero) ? Number(numero.replace(",", ".")) : 0;
  return fraccion ? [...propias, String(Number((fraccion * 100).toFixed(6)))] : propias;
}
