import type { ProyectoDetalle } from "@/features/proyectos/types";

/** La última evaluación tal como la trae el detalle del proyecto. */
export type EvaluacionDetalle = ProyectoDetalle["evaluaciones"][number];
