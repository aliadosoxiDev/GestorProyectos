import "server-only";
import catalogo from "../../../contenido/unspsc.json";

// Catálogo de clases de Licitarus derivado de SECOP I. Un producto hereda la clase de sus seis primeros dígitos.
const sinonimos = new Map([
  ["interventoria", ["supervision", "ingenieria", "gerencia"]],
  ["obra", ["construccion", "edificacion"]],
  ["vigilancia", ["seguridad", "guardias"]],
  ["aseo", ["limpieza"]],
  ["papeleria", ["oficina"]],
]);

const palabras = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").split(/[^a-z0-9]+/).filter(Boolean);

export function buscarUnspsc(consulta: string) {
  const codigo = consulta.trim().replace(/^V1\./i, "").replace(/\s/g, "");
  if (/^\d{6}(?:\d{2})?$/.test(codigo)) {
    return catalogo.filter((c) => c.codigo === codigo.slice(0, 6) + "00");
  }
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
