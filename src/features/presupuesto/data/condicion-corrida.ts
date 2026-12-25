import "server-only";
import { and, eq } from "drizzle-orm";
import { presupuestos } from "@/db/schema";

/**
 * La fila del proyecto mientras Hugo arma. Hay una sola fila por proyecto:
 * con `corrida` (su `armandoDesde`), solo si es esa corrida y no otra que se
 * pidió después de detenerla.
 */
export const armandoEnCorrida = (proyectoId: string, corrida?: Date) =>
  and(eq(presupuestos.proyectoId, proyectoId), eq(presupuestos.estado, "armando"), corrida && eq(presupuestos.armandoDesde, corrida));
