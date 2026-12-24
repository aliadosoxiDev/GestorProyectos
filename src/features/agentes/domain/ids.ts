/**
 * Lo que pidió Hugo con los ids sin corchetes. En su contexto van entre
 * corchetes ("[abc]") y a veces los copia así, y entonces ningún id se encuentra.
 */
export function sinCorchetes<T>(valor: T): T {
  if (typeof valor === "string") return valor.replace(/^\[([^[\]\s]+)\]$/, "$1") as T;
  if (Array.isArray(valor)) return valor.map(sinCorchetes) as T;
  if (valor && typeof valor === "object") return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, sinCorchetes(v)])) as T;
  return valor;
}
