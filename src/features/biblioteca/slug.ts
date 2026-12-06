/**
 * Id legible de un archivo subido, sacado de su título: lo usan Hugo (en el
 * índice y en sus herramientas) y la URL del detalle. "Concepto tributario:
 * autorretención en OXI-R" → "concepto-tributario-autorretencion-en-oxi-r".
 */
export function slugDe(titulo: string): string {
  const slug = titulo
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return slug || "documento";
}

/** `base` si está libre, si no `base-2`, `base-3`... */
export function slugLibre(base: string, ocupados: Iterable<string>): string {
  const usados = new Set(ocupados);
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidato = `${base}-${n}`;
    if (!usados.has(candidato)) return candidato;
  }
}
