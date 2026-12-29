import type { EstadoProyecto } from "@/db/schema";
import type { ActividadHugo } from "./actividad-hugo";
import type { UbicacionEscritorio } from "./escritorio";
import { etapaDe, type IdEtapa } from "./etapas";

export type AccesoCarpeta = UbicacionEscritorio & { etiqueta: string };

/** Pocos y cortos: se leen de un vistazo y caben en las dos filas de la carpeta. */
export const MAX_ACCESOS = 3;

type ProyectoConAccesos = {
  estado: EstadoProyecto;
  actividadHugo: Pick<ActividadHugo, "etapa" | "estado"> | null;
  requisitosCumplen: number;
  requisitosEvaluables: number;
};

/** Lo que más se abre en cada etapa, en orden. */
const POR_ETAPA: Record<IdEtapa, readonly AccesoCarpeta[]> = {
  ideacion: [
    { carpeta: "idea", etiqueta: "Idea" },
    { carpeta: "alcance", etiqueta: "Alcance" },
    { carpeta: "expediente", etiqueta: "Expediente" },
  ],
  estructuracion: [
    { carpeta: "presupuesto", etiqueta: "Presupuesto" },
    { carpeta: "evaluacion", etiqueta: "Requisitos" },
    { carpeta: "expediente", etiqueta: "Expediente" },
  ],
  formulacion: [
    { carpeta: "documento", etiqueta: "Documento" },
    { carpeta: "mga", etiqueta: "MGA" },
    { carpeta: "radicacion", etiqueta: "Radicación" },
  ],
};

/** Lo que espera a una persona, con el lugar donde se resuelve. */
function pendiente({ estado, actividadHugo }: ProyectoConAccesos): AccesoCarpeta | null {
  if (estado === "en_revision") return { carpeta: "evaluacion", pieza: "revision", etiqueta: "Revisar evaluación" };
  if (actividadHugo?.estado === "esperando_respuesta") return { carpeta: "idea", pieza: "ficha", etiqueta: "Responder a Hugo" };
  if (actividadHugo?.estado !== "por_revisar") return null;
  return actividadHugo.etapa === "formulacion"
    ? { carpeta: "documento", etiqueta: "Revisar documento" }
    : { carpeta: "idea", pieza: "ficha", etiqueta: "Revisar idea" };
}

/**
 * Lo que asoma al abrir la carpeta de un proyecto: primero lo que espera al
 * equipo, luego cuántos requisitos cumple y, en lo que quede, los accesos de su
 * etapa. Ninguna carpeta del escritorio sale dos veces, salvo la evaluación,
 * que puede traer la revisión y la cifra.
 */
export function accesosDeCarpeta(p: ProyectoConAccesos): AccesoCarpeta[] {
  const accesos: AccesoCarpeta[] = [];
  const porHacer = pendiente(p);
  if (porHacer) accesos.push(porHacer);
  if (p.requisitosEvaluables > 0) {
    accesos.push({ carpeta: "evaluacion", pieza: "requisitos", etiqueta: `Cumple ${p.requisitosCumplen} de ${p.requisitosEvaluables}` });
  }
  const usadas = new Set(accesos.map((a) => a.carpeta));
  accesos.push(...POR_ETAPA[etapaDe(p.estado).id].filter((a) => !usadas.has(a.carpeta)));
  return accesos.slice(0, MAX_ACCESOS);
}
