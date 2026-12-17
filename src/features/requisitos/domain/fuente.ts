import type { Bloque } from "@/lib/bloques-de-texto";

/**
 * El numeral de la lista de donde sale un requisito, por su código: `ORD-02A`
 * es el numeral 2a. Si la lista no tiene ese numeral con letra, la letra puede
 * ser un literal dentro del numeral (`OXIRP-10B` es el literal B del numeral
 * 10). Si tampoco, el requisito no figura en la lista: sale del Manual o del
 * Decreto.
 */
export function numeralDeRequisito(codigo: string, bloques: Bloque[]): string | null {
  const m = /-(\d+)([A-Z]?)$/.exec(codigo);
  if (!m) return null;
  const numero = String(Number(m[1]));
  const letra = m[2].toLowerCase();
  const filas = new Map<string, string>();
  for (const b of bloques) {
    if (b.tipo === "fila" && b.numeral && !filas.has(b.numeral)) filas.set(b.numeral, b.celdas[0]);
  }
  if (filas.has(numero + letra)) return numero + letra;
  const base = filas.get(numero);
  if (letra && base && new RegExp(`(^|[\\s(])${letra}\\)`, "i").test(base)) return numero;
  return null;
}
