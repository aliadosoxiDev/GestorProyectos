import type { FilaPresupuesto } from "@/db/schema";

/** Lo más que puede durar una corrida de Hugo: Inngest la cancela al pasarlo (`armar-presupuesto`). */
export const MINUTOS_PARA_ARMAR = 30;

/** El tope más lo que una corrida puede esperar en la cola de Inngest antes de empezar. */
export const MINUTOS_ARMADO_VENCIDO = MINUTOS_PARA_ARMAR + 10;

type FilaConEstado = Pick<FilaPresupuesto, "estado" | "armandoDesde" | "updatedAt">;

/**
 * Una fila en `armando` desde hace más de lo que puede durar una corrida es
 * de una corrida que se perdió: Inngest la canceló o nunca la recibió. Las
 * filas de antes de `armandoDesde` se miden con su última actualización.
 */
export function armadoVencido(fila: FilaConEstado, ahora: Date) {
  if (fila.estado !== "armando") return false;
  const desde = fila.armandoDesde ?? fila.updatedAt;
  return ahora.getTime() - desde.getTime() > MINUTOS_ARMADO_VENCIDO * 60_000;
}

/** La fila como se muestra: una corrida perdida cuenta como fallida, y se puede volver a armar. */
export function conEstadoVigente<T extends FilaConEstado & Pick<FilaPresupuesto, "error">>(fila: T | null, ahora: Date): T | null {
  if (!fila || !armadoVencido(fila, ahora)) return fila;
  return { ...fila, estado: "fallido", error: "Hugo no terminó de armarlo a tiempo." };
}
