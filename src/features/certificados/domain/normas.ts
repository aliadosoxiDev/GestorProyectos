import type { CertificadoRedactado } from "@/db/schema";
import { textosDelDocumento } from "./forma";

/** Una norma que el documento cita: "Ley 1819 de 2016", "Decreto Legislativo 1389 de 2026". */
export type CitaNorma = { cita: string; numero: string; anio: string | null; donde: string };

const CITA =
  /\b(Ley|Decreto(?:\s+Legislativo|\s+Ley)?|Resoluci[oó]n|Ordenanza|Acuerdo|Circular|Conpes|CONPES)\s+(?:(?:No\.?|N[°º.]|n[uú]mero)\s*)?(\d[\d.]*\d|\d)(?:\s+(?:de|del)\s+(?:\d{1,2}\s+de\s+\p{L}+\s+de\s+)?(\d{4}))?/giu;

/** Si la posición está dentro de un corchete abierto: "[Ordenanza No. 12 de 2024]" lo completa la entidad. */
function entreCorchetes(texto: string, i: number) {
  const antes = texto.slice(0, i);
  return antes.lastIndexOf("[") > antes.lastIndexOf("]");
}

/** Los acuerdos municipales con número y año que cita un texto, sin los que van entre corchetes. */
export const acuerdosCitados = (texto: string): string[] =>
  [...texto.matchAll(CITA)].filter((m) => /^acuerdo$/i.test(m[1]) && m[3] && !entreCorchetes(texto, m.index)).map((m) => `${m[2].replace(/\./g, "")} de ${m[3]}`);

/** Las normas que cita el documento, una vez cada una, sin las que van entre corchetes. */
export function citasDeNormas(c: CertificadoRedactado): CitaNorma[] {
  const vistas = new Map<string, CitaNorma>();
  for (const { donde, texto } of textosDelDocumento(c)) {
    for (const m of texto.matchAll(CITA)) {
      if (entreCorchetes(texto, m.index)) continue;
      const numero = m[2].replace(/\./g, "").replace(/^0+(?=\d)/, "");
      const anio = m[3] ?? null;
      const k = `${m[1].toLowerCase().split(/\s+/)[0]} ${numero} ${anio ?? ""}`;
      if (!vistas.has(k)) vistas.set(k, { cita: m[0].trim(), numero, anio, donde });
    }
  }
  return [...vistas.values()];
}

/**
 * Expresión regular, válida en Postgres (`~*`) y en JavaScript, que reconoce
 * la norma en otro texto aunque cambie la forma: "Ley 1819 de 2016",
 * "LEY No. 1.819 del 29 de diciembre de 2016", "Decreto Legislativo 1389".
 */
export function patronDeCita({ numero, anio }: Pick<CitaNorma, "numero" | "anio">) {
  const cifras = `0*${numero.split("").join("\\.?")}`;
  const deAnio = anio ? `[^0-9]{1,30}([0-9]{1,2}[^0-9]{1,25})?${anio}` : "";
  return `(ley|decreto|resoluci.n|ordenanza|acuerdo|circular|conpes)[^0-9]{0,40}${cifras}${deAnio}([^0-9]|$)`;
}

/** Si la norma aparece en alguno de los textos que ya están en memoria (la guía del tipo, las indicaciones del equipo). */
export function citadaEn(cita: Pick<CitaNorma, "numero" | "anio">, textos: readonly string[]) {
  const re = new RegExp(patronDeCita(cita), "iu");
  return textos.some((t) => re.test(t));
}

/**
 * Las normas citadas que no tienen fuente: no están en la biblioteca, en el
 * expediente, en la guía del tipo ni en las indicaciones del equipo. Así se
 * detecta una ley inventada por el modelo.
 */
export function erroresDeNormas(citas: readonly CitaNorma[], conFuente: readonly boolean[]): string[] {
  return citas
    .filter((_, i) => !conFuente[i])
    .map((c) => `${c.donde[0].toUpperCase()}${c.donde.slice(1)} cita "${c.cita}", que no está en la biblioteca ni en el expediente. Quítala o déjala entre corchetes para que la entidad la confirme.`);
}
