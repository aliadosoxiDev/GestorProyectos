/** Una versión sin huella sigue siendo independiente aunque tenga el mismo nombre. */
export function sinCopias<T extends { nombre: string; sha256: string | null }>(documentos: T[]) {
  const originales = new Map<string, string>();
  const copias: { nombre: string; original: string }[] = [];
  const unicos = documentos.filter(({ nombre, sha256 }) => {
    if (!sha256) return true;
    const original = originales.get(sha256);
    if (original !== undefined) {
      copias.push({ nombre, original });
      return false;
    }
    originales.set(sha256, nombre);
    return true;
  });
  return { unicos, copias };
}
