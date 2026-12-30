import type { PiezaDelAlcance } from "@/db/schema";

/** De qué sale cada pieza, en el orden en que se ponen al día. */
const SALE_DE: Record<PiezaDelAlcance, readonly PiezaDelAlcance[]> = {
  idea: [],
  presupuesto: ["idea"],
  evaluacion: ["presupuesto"],
  mga: ["idea", "presupuesto"],
  formatos: ["idea", "presupuesto"],
  documento: ["idea", "presupuesto", "mga"],
};

/** Por qué una pieza ya no se rehace con un botón en la etapa en que va el proyecto. */
export const YA_NO_SE_REHACE: Record<PiezaDelAlcance, string> = {
  idea: "La ficha solo se rehace en Ideación. Corrige en el presupuesto, la MGA y el documento lo que dependa de este cambio y márcala como revisada.",
  presupuesto: "En esta etapa el presupuesto no se vuelve a armar. Corrige a mano lo que cambie y márcalo como revisado.",
  evaluacion: "Los requisitos no se pueden evaluar ahora. Revisa si Hugo ya está en eso o si falta la clasificación del proyecto.",
  mga: "En esta etapa el modelo no se vuelve a armar.",
  formatos: "Los formatos se llenan con la idea aprobada, y todavía no hay una.",
  documento: "En esta etapa el documento no se vuelve a redactar. Corrige lo que cambie y márcalo como revisado.",
};

export type PasoAlcance =
  /** Se puede rehacer ya. */
  | { tipo: "actualizar" }
  /** Sale de otras que también están atrás: rehacerla ahora repetiría sus cifras viejas. */
  | { tipo: "antes"; piezas: PiezaDelAlcance[] }
  /** Hay una idea nueva sin aprobar, y todo lo demás sale de la aprobada. */
  | { tipo: "aprobar_idea" }
  | { tipo: "cerrada" };

/** Qué le toca al equipo con una pieza que se hizo con el alcance anterior. */
export function pasoDelAlcance({
  pieza,
  atrasadas,
  ideaPorAprobar,
  sePuede,
}: {
  pieza: PiezaDelAlcance;
  atrasadas: readonly PiezaDelAlcance[];
  ideaPorAprobar: boolean;
  /** Si la etapa del proyecto deja rehacer esta pieza. */
  sePuede: boolean;
}): PasoAlcance {
  const antes = SALE_DE[pieza].filter((p) => atrasadas.includes(p));
  if (antes.length > 0) return { tipo: "antes", piezas: antes };
  if (pieza !== "idea" && ideaPorAprobar) return { tipo: "aprobar_idea" };
  return { tipo: sePuede ? "actualizar" : "cerrada" };
}
