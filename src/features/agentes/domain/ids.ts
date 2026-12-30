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

/** Con cuántos caracteres empieza un id corto. */
const LARGO_MINIMO = 4;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Los campos de una operación que llevan ids del modelo. En los demás, un texto parecido a un id se deja como está. */
const CAMPOS_CON_ID = new Set(["id", "padreId", "causaIds", "objetivoId", "sitioIds", "productoId", "refId", "indicadorId"]);

/** Los ids de todos los elementos de un modelo, en cualquier nivel. */
export function idsDe(valor: unknown, ids = new Set<string>()): Set<string> {
  if (Array.isArray(valor)) for (const v of valor) idsDe(v, ids);
  else if (valor && typeof valor === "object") {
    for (const [campo, v] of Object.entries(valor)) {
      if (campo === "id" && typeof v === "string") ids.add(v);
      else idsDe(v, ids);
    }
  }
  return ids;
}

/**
 * El id como lo ve Hugo: el comienzo del verdadero, lo justo para no
 * confundirlo con otro. Copiar uno de 36 caracteres sale caro y a veces mal.
 * Sale del propio id y no de su posición: no cambia al agregar o quitar
 * elementos, y uno mal copiado no cae en el elemento de al lado.
 */
export function idCorto(id: string, ids: ReadonlySet<string>): string {
  if (!UUID.test(id)) return id;
  for (let largo = LARGO_MINIMO; largo < id.length; largo++) {
    const corto = id.slice(0, largo);
    if (!corto.endsWith("-") && ![...ids].some((otro) => otro !== id && otro.startsWith(corto))) return corto;
  }
  return id;
}

/** El texto con los ids entre corchetes en su forma corta. */
export const conIdsCortos = (texto: string, ids: ReadonlySet<string>) =>
  texto.replace(/\[([^[\]\s]+)\]/g, (igual, id: string) => (ids.has(id) ? `[${idCorto(id, ids)}]` : igual));

/** El id verdadero de uno corto. Si no es de ningún elemento o es de varios, queda como vino. */
export function idCompleto(corto: string, ids: ReadonlySet<string>): string {
  if (ids.has(corto) || corto.length < LARGO_MINIMO) return corto;
  const posibles = [...ids].filter((id) => id.startsWith(corto.toLowerCase()));
  return posibles.length === 1 ? posibles[0] : corto;
}

/** Lo que pidió Hugo, con los ids verdaderos en los campos que llevan ids. */
export function conIdsCompletos<T>(valor: T, ids: ReadonlySet<string>): T {
  if (Array.isArray(valor)) return valor.map((v) => conIdsCompletos(v, ids)) as T;
  if (!valor || typeof valor !== "object") return valor;
  const completo = (v: unknown) => (typeof v === "string" ? idCompleto(v, ids) : v);
  return Object.fromEntries(
    Object.entries(valor).map(([campo, v]) => [campo, !CAMPOS_CON_ID.has(campo) ? conIdsCompletos(v, ids) : Array.isArray(v) ? v.map(completo) : completo(v)]),
  ) as T;
}
