/**
 * Una cifra que escribe el equipo, como se escribe en Colombia: punto de miles
 * y coma decimal ("1.250.000", "2,5"). Si solo hay puntos, un punto seguido de
 * tres dígitos es de miles ("1.250") y si no, decimal ("2.5"). Acepta el
 * símbolo de pesos o de porcentaje y espacios. Devuelve null si está vacía y
 * undefined si no es un número válido o es negativo.
 */
export function leerCifra(texto: string): number | null | undefined {
  const limpio = texto.replace(/[$%\s]/g, "");
  if (limpio === "") return null;
  if (!/^\d[\d.,]*$/.test(limpio)) return undefined;

  let normal: string;
  if (limpio.includes(",")) {
    if (limpio.split(",").length > 2) return undefined;
    normal = limpio.replace(/\./g, "").replace(",", ".");
  } else {
    const partes = limpio.split(".");
    const miles = partes.length > 2 || (partes.length === 2 && partes[1].length === 3);
    normal = miles ? partes.join("") : limpio;
  }
  const n = Number(normal);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
