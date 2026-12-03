import type { Modalidad } from "@/db/schema";

/** Nombre y alcance de cada modalidad, para elegirla al crear el proyecto. */
export const MODALIDADES_PROYECTO: Record<Modalidad, { nombre: string; descripcion: string }> = {
  oxi_reconstruccion: {
    nombre: "Obras por Impuestos para la Reconstrucción",
    descripcion: "Además de los requisitos de OxI, demuestra la afectación registrada por la UNGRD y la relación directa del proyecto con la reconstrucción.",
  },
  oxi_tradicional: {
    nombre: "Obras por Impuestos",
    descripcion: "Modalidad ordinaria en municipios ZOMAC y territorios habilitados, con focalización en la Construcción de Paz.",
  },
};

/** Las modalidades en el orden en que se ofrecen. */
export const MODALIDADES = Object.keys(MODALIDADES_PROYECTO) as [Modalidad, ...Modalidad[]];
