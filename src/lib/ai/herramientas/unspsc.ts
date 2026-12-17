import "server-only";
import catalogo from "../../../../contenido/unspsc.json";

// Catálogo de clases de Licitarus derivado de SECOP I. Un producto hereda la clase de sus seis primeros dígitos.
const sinonimos = new Map([
  ["interventoria", ["supervision", "ingenieria", "gerencia"]],
  ["obra", ["construccion", "edificacion"]],
  ["vigilancia", ["seguridad", "guardias"]],
  ["aseo", ["limpieza"]],
  ["papeleria", ["oficina"]],
]);

const palabras = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter(Boolean);

/**
 * Prefijo efectivo de un código según su nivel: segmento (2 dígitos), familia
 * (4), clase (6) o producto (8). Los pares de ceros finales marcan el nivel:
 * 80110000 es la familia 8011, no la clase 801100. Acepta el código escrito por
 * nivel ("8011") y el prefijo "V1." de SECOP II. Null si no es un código.
 * Adaptado de `licitarus:lib/unspsc/prefijo.ts`.
 */
export function prefijoUnspsc(codigo: string): string | null {
  const limpio = codigo.trim().replace(/^V\d+\./i, "").replace(/\s/g, "");
  if (!/^(?:\d{2}|\d{4}|\d{6}|\d{8})$/.test(limpio)) return null;
  let prefijo = limpio.padEnd(8, "0");
  while (prefijo.length > 2 && prefijo.endsWith("00")) prefijo = prefijo.slice(0, -2);
  return prefijo;
}

/** Hasta ocho clases del catálogo. Un producto devuelve su clase y una familia o un segmento, sus clases. */
export function buscarUnspsc(consulta: string) {
  const prefijo = prefijoUnspsc(consulta);
  if (prefijo) return catalogo.filter((c) => c.codigo.startsWith(prefijo.slice(0, 6))).slice(0, 8);
  const tokens = palabras(consulta).filter((p) => !["de", "del", "la", "el", "los", "las", "y", "para", "en"].includes(p));
  if (!tokens.length) return [];
  const variantes = tokens.map((t) => {
    const singular = t.length > 3 ? t.replace(/s$/, "") : t;
    return [t, singular, ...(sinonimos.get(singular) ?? [])];
  });
  return catalogo.flatMap((clase) => {
    const terminos: string[] = [];
    for (const [nivel, texto] of [clase.nombre, clase.familia, clase.segmento].entries()) {
      terminos.push(...palabras(texto));
      if (variantes.every((grupo) => grupo.some((v) => terminos.some((p) => p.startsWith(v))))) {
        return [{ clase, nivel }];
      }
    }
    return [];
  }).sort((a, b) => a.nivel - b.nivel).slice(0, 8).map((r) => r.clase);
}
