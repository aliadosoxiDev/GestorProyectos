/**
 * Lo que hace cada entidad en todo proyecto de Obras por Impuestos, con las
 * palabras de la MGA del Eje Cafetero completadas con las de Córdoba, San Rafael
 * y Segovia (`docs/planes/2026-12-hugo-cinco-expedientes-mga.md`). Va fijo porque
 * Hugo lo redactaba distinto en cada corrida. No dice quién formula o presenta
 * el proyecto ni quién lo mantiene: eso cambia de un proyecto a otro.
 */
export const PAPELES = {
  sector: "Verifica y avala los aspectos técnicos sectoriales y emite el concepto de viabilidad sectorial.",
  art: "Coordina el mecanismo de Obras por Impuestos, administra el Banco de Proyectos, verifica los requisitos y emite los actos administrativos.",
  dnp: "Valida la metodología (MGA) y hace el control posterior en el Banco de Proyectos.",
  contribuyente: "Financia el proyecto mediante Obras por Impuestos.",
  territorial: "Entrega información para los estudios, acompaña la ejecución y recibe el proyecto al terminar.",
  comunidad: "Usa, se apropia y cuida lo entregado.",
} as const;

export type Papel = keyof typeof PAPELES;
export const CLAVES_PAPEL = Object.keys(PAPELES) as [Papel, ...Papel[]];

/** La contribución de un participante: su papel fijo y después lo propio del proyecto. */
export function contribucionDe(papel: Papel | null | undefined, propio: string): string {
  if (!papel) return propio;
  const fijo = PAPELES[papel];
  return [fijo, propio.replace(fijo, "").trim()].filter(Boolean).join(" ");
}
