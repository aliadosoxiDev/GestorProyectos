/** Los campos del cierre estructurado del turno en el hilo de la idea. */
const CAMPOS = ["tipo", "ajuste", "opciones", "hallazgos"] as const;

/** Una línea que abre un campo del cierre: `opciones:`, `**tipo**:`, `"ajuste":`. */
const INICIO_CAMPO = new RegExp(`^\\s*[*_\`"']*(${CAMPOS.join("|")})[*_\`"']*\\s*:`, "i");

/** Un objeto JSON que abre con un campo del cierre, con su bloque de código si lo tiene. */
const CIERRE_JSON = new RegExp(`(?:^|\\n)[ \\t]*(?:\`\`\`\\w*\\s*)?\\{\\s*"(?:${CAMPOS.join("|")})"\\s*:`, "i");

/** Un bloque de código recién abierto, vacío o con solo la llave: el cierre mientras llega. */
const BLOQUE_ABIERTO = /(?:^|\n)[ \t]*```\w*\s*\{?\s*$/;

/** Quita el cierre escrito como JSON, también a medio escribir, para que no asome en vivo. */
function sinCierreJson(texto: string): string {
  const cierre = CIERRE_JSON.exec(texto);
  if (cierre) return texto.slice(0, cierre.index).trimEnd();
  // Con las vallas en pares, la última cierra un bloque que sí es de la respuesta.
  const abierto = (texto.match(/```/g)?.length ?? 0) % 2 === 1;
  return abierto ? texto.replace(BLOQUE_ABIERTO, "").trimEnd() : texto;
}

/**
 * Quita del final de la respuesta los campos del cierre que el modelo escribió
 * como texto («opciones: …», «tipo: null»…). Se piden aparte en el cierre
 * estructurado, pero modelos como Qwen los copian también en la respuesta y el
 * equipo los veía en crudo. Solo corta si desde ahí aparecen al menos dos
 * campos distintos: una línea suelta como «Opciones: A o B» es respuesta.
 * Un JSON que abre con uno de esos campos se corta siempre.
 */
export function sinCierreEscrito(original: string): string {
  const texto = sinCierreJson(original);
  const lineas = texto.split("\n");
  for (let i = 0; i < lineas.length; i++) {
    if (!INICIO_CAMPO.test(lineas[i])) continue;
    const campos = new Set(lineas.slice(i).flatMap((l) => l.match(INICIO_CAMPO)?.[1]?.toLowerCase() ?? []));
    if (campos.size >= 2) return lineas.slice(0, i).join("\n").trimEnd();
  }
  return texto;
}
