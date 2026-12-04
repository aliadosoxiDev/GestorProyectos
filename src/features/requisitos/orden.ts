export type Direccion = "subir" | "bajar";

/**
 * Intercambia el elemento `id` con el vecino más cercano de su mismo grupo en
 * la dirección dada. Los activos se muestran agrupados por documento y los
 * inactivos aparte, así que un requisito solo salta sobre otro del mismo estado
 * y, si está activo, del mismo documento. Si no hay vecino, devuelve la lista igual.
 */
export function moverEnLista<T extends { id: string; activo: boolean; documento: string }>(
  lista: T[],
  id: string,
  direccion: Direccion,
): T[] {
  const i = lista.findIndex((f) => f.id === id);
  if (i === -1) return lista;
  const paso = direccion === "subir" ? -1 : 1;
  let j = i + paso;
  const mismoGrupo = (f: T) => f.activo === lista[i].activo && (!f.activo || f.documento === lista[i].documento);
  while (j >= 0 && j < lista.length && !mismoGrupo(lista[j])) j += paso;
  if (j < 0 || j >= lista.length) return lista;
  const nueva = [...lista];
  [nueva[i], nueva[j]] = [nueva[j], nueva[i]];
  return nueva;
}
