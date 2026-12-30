import type { AlDiaAlcance, CambioAlcance, DiferenciaAlcance, PiezaDelAlcance } from "@/db/schema";

/** Lo que se hace con el alcance, con la carpeta donde se ve y en el orden en que se pone al día. Los certificados llevan su propia vigencia. */
export const PIEZAS_DEL_ALCANCE = {
  idea: { nombre: "Ficha de la idea", carpeta: "idea", pieza: "ficha" },
  presupuesto: { nombre: "Presupuesto y cronograma", carpeta: "presupuesto", pieza: undefined },
  evaluacion: { nombre: "Evaluación de requisitos", carpeta: "evaluacion", pieza: "requisitos" },
  mga: { nombre: "Modelo MGA", carpeta: "mga", pieza: "arboles" },
  formatos: { nombre: "Formatos", carpeta: "idea", pieza: "formatos" },
  documento: { nombre: "Documento técnico", carpeta: "documento", pieza: undefined },
} as const satisfies Record<PiezaDelAlcance, { nombre: string; carpeta: string; pieza: string | undefined }>;

/** Lo que cambia tras una visita. Los demás campos son el municipio o un componente. */
export const DATOS_DE_LA_VISITA: ReadonlySet<string> = new Set(["Concepto", "Soporte", "Nombre", "Institución"]);

/**
 * Si el cambio toca qué cubre el proyecto. Un concepto nuevo tras una visita no
 * cambia sedes ni cantidades: no deja atrás la idea ni el presupuesto.
 */
export const cambiaCobertura = (d: DiferenciaAlcance): boolean =>
  d.entran.length > 0 || d.salen.length > 0 || d.municipios !== null || d.cambian.some((c) => c.campos.some((x) => !DATOS_DE_LA_VISITA.has(x.campo)));

/** Los cambios de cobertura confirmados después de una fecha: lo que no alcanzó a entrar en algo hecho ese día. */
export const cambiosDesde = <T extends { estado: CambioAlcance["estado"]; diferencia: DiferenciaAlcance; resueltoEn: Date | null }>(cambios: readonly T[], desde: Date): T[] =>
  cambios.filter((c) => c.estado === "confirmado" && c.resueltoEn && c.resueltoEn > desde && cambiaCobertura(c.diferencia));

export type Atrasado = { pieza: PiezaDelAlcance; hechoEn: Date; cambioEn: Date };

/** Lo que se hizo antes del último cambio de cobertura y nadie ha dado por revisado desde entonces. */
export function atrasadosPorAlcance(hechos: Partial<Record<PiezaDelAlcance, Date | null>>, cambios: readonly { diferencia: DiferenciaAlcance; resueltoEn: Date | null }[], alDia: AlDiaAlcance): Atrasado[] {
  const fechas = cambios.flatMap((c) => (c.resueltoEn && cambiaCobertura(c.diferencia) ? [c.resueltoEn.getTime()] : []));
  if (fechas.length === 0) return [];
  const cambioEn = new Date(Math.max(...fechas));
  return (Object.keys(PIEZAS_DEL_ALCANCE) as PiezaDelAlcance[]).flatMap((pieza) => {
    const hechoEn = hechos[pieza];
    const revisado = alDia[pieza]?.en;
    if (!hechoEn || hechoEn >= cambioEn || (revisado && new Date(revisado) >= cambioEn)) return [];
    return [{ pieza, hechoEn, cambioEn }];
  });
}
