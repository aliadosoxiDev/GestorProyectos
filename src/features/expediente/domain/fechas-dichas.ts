import { claveEncabezado } from "@/lib/libros";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const clave = (mes: number, dia: number) => `${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

/**
 * Los días que nombra un texto, como `MM-DD`: «14 de diciembre», «14 dic»,
 * «14/12/2026» o «2026-12-14». Sin el año, porque el equipo casi nunca lo repite.
 */
export function diasDichos(texto: string): Set<string> {
  const plano = claveEncabezado(texto);
  const dias = new Set<string>();
  // «Del 1 al 15 de febrero» nombra los dos días.
  for (const m of plano.matchAll(/(?<!\d)(?:(\d{1,2})(?:ro|°|º)? (?:al?|y|hasta el) )?(\d{1,2})(?:ro|°|º)? ?(?:de |del )?(?:mes de )?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)(?:ro|rero|zo|il|o|io|sto|tiembre|iembre|ubre)?\b/g)) {
    const mes = MESES.indexOf(m[3] === "set" ? "sep" : m[3]) + 1;
    dias.add(clave(mes, Number(m[2])));
    if (m[1]) dias.add(clave(mes, Number(m[1])));
  }
  for (const m of texto.matchAll(/(?<!\d)20\d{2}[-/](\d{1,2})[-/](\d{1,2})(?!\d)/g)) dias.add(clave(Number(m[1]), Number(m[2])));
  for (const m of texto.matchAll(/(?<![\d/-])(\d{1,2})[-/.](\d{1,2})[-/.](?:20)?\d{2}(?!\d)/g)) dias.add(clave(Number(m[2]), Number(m[1])));
  return dias;
}

/** Si el inicio o el fin de una actividad está en lo que escribió el equipo. El otro suele salir de la duración. */
export const laDijoElEquipo = ({ inicio, fin }: { inicio?: string; fin?: string }, dichos: ReadonlySet<string>) => [inicio, fin].some((f) => f !== undefined && dichos.has(f.slice(5)));
