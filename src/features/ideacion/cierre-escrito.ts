/** Los campos del cierre estructurado del turno en el hilo de la idea. */
const CAMPOS = ["tipo", "ajuste", "opciones", "hallazgos"] as const;

/** Una línea que abre un campo del cierre: `opciones:`, `**tipo**:`, `"ajuste":`. */
const INICIO_CAMPO = new RegExp(`^\\s*[*_\`"']*(${CAMPOS.join("|")})[*_\`"']*\\s*:`, "i");

/**
 * Quita del final de la respuesta los campos del cierre que el modelo escribió
 * como texto («opciones: …», «tipo: null»…). Se piden aparte en el cierre
 * estructurado, pero modelos como Qwen los copian también en la respuesta y el
 * equipo los veía en crudo. Solo corta si desde ahí aparecen al menos dos
 * campos distintos: una línea suelta como «Opciones: A o B» es respuesta.
 */
export function sinCierreEscrito(texto: string): string {
  const lineas = texto.split("\n");
  for (let i = 0; i < lineas.length; i++) {
    if (!INICIO_CAMPO.test(lineas[i])) continue;
    const campos = new Set(lineas.slice(i).flatMap((l) => l.match(INICIO_CAMPO)?.[1]?.toLowerCase() ?? []));
    if (campos.size >= 2) return lineas.slice(0, i).join("\n").trimEnd();
  }
  return texto;
}
