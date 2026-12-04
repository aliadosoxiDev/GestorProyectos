export type Direccion = "subir" | "bajar";

/**
 * Intercambia el elemento `id` con el vecino más cercano de su mismo estado en
 * la dirección dada. Los inactivos se muestran aparte, así que un activo nunca
 * salta sobre uno inactivo ni al revés. Si no hay vecino, devuelve la lista igual.
 */
export function moverEnLista<T extends { id: string; activo: boolean }>(lista: T[], id: string, direccion: Direccion): T[] {
  const i = lista.findIndex((f) => f.id === id);
  if (i === -1) return lista;
  const paso = direccion === "subir" ? -1 : 1;
  let j = i + paso;
  while (j >= 0 && j < lista.length && lista[j].activo !== lista[i].activo) j += paso;
  if (j < 0 || j >= lista.length) return lista;
  const nueva = [...lista];
  [nueva[i], nueva[j]] = [nueva[j], nueva[i]];
  return nueva;
}
