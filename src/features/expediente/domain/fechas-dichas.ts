import { claveEncabezado } from "@/lib/libros";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «14 de diciembre», «14 dic» y «del 1 al 15 de febrero», que nombra dos días. Va sobre un texto sin tildes ni mayúsculas. */
const DIA_Y_MES = /(?<!\d)(?:(\d{1,2})(?:ro|°|º)? (?:al?|y|hasta el) )?(\d{1,2})(?:ro|°|º)? ?(?:de |del )?(?:mes de )?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)(?:ro|rero|zo|il|o|io|sto|tiembre|iembre|ubre)?\b/g;

const clave = (mes: number, dia: number) => `${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

/**
 * Los días que nombra un texto, como `MM-DD`: «14 de diciembre», «14 dic»,
 * «14/12/2026» o «2026-12-14». Sin el año, porque el equipo casi nunca lo repite.
 */
export function diasDichos(texto: string): Set<string> {
  const plano = claveEncabezado(texto);
  const dias = new Set<string>();
  // «Del 1 al 15 de febrero» nombra los dos días.
  for (const m of plano.matchAll(DIA_Y_MES)) {
    const mes = MESES.indexOf(m[3] === "set" ? "sep" : m[3]) + 1;
    dias.add(clave(mes, Number(m[2])));
    if (m[1]) dias.add(clave(mes, Number(m[1])));
  }
  for (const m of texto.matchAll(/(?<!\d)20\d{2}[-/](\d{1,2})[-/](\d{1,2})(?!\d)/g)) dias.add(clave(Number(m[1]), Number(m[2])));
  for (const m of texto.matchAll(/(?<![\d/-])(\d{1,2})[-/.](\d{1,2})[-/.](?:20)?\d{2}(?!\d)/g)) dias.add(clave(Number(m[2]), Number(m[1])));
  return dias;
}

/**
 * Las fechas de un texto con su año, si lo dicen: `AAAA-MM-DD`, o `MM-DD` sin
 * él. En «del 14 de marzo al 13 de enero de 2028», la primera va sin año.
 */
export function fechasEscritas(texto: string): { texto: string; dia: string }[] {
  const plano = claveEncabezado(texto);
  const elAno = /[\s,/-]*(?:de |del )?(20\d{2})\b/y;
  return [...plano.matchAll(DIA_Y_MES)].flatMap((m) => {
    elAno.lastIndex = m.index + m[0].length;
    const ano = elAno.exec(plano)?.[1];
    const mes = MESES.indexOf(m[3] === "set" ? "sep" : m[3]) + 1;
    return [m[1], m[2]].filter(Boolean).map((d) => ({ texto: `${Number(d)} de ${m[3]}${ano ? ` de ${ano}` : ""}`, dia: `${ano ? `${ano}-` : ""}${clave(mes, Number(d))}` }));
  });
}

/** Si el inicio o el fin de una actividad está en lo que escribió el equipo. El otro suele salir de la duración. */
export const laDijoElEquipo = ({ inicio, fin }: { inicio?: string; fin?: string }, dichos: ReadonlySet<string>) => [inicio, fin].some((f) => f !== undefined && dichos.has(f.slice(5)));
