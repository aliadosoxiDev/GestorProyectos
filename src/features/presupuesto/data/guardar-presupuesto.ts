import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { presupuestos, type Cronograma, type Presupuesto } from "@/db/schema";
import { armandoEnCorrida } from "./condicion-corrida";

type Guardado = {
  proyectoId: string;
  presupuesto: Presupuesto;
  cronograma: Cronograma;
  /** La versión que se leyó antes de cambiarlo. 0 si todavía no había. */
  version: number;
  /** Quién lo editó. Null cuando guarda Hugo, que no cambia el último editor. */
  editadoPor: string | null;
  /** Cuando guarda Hugo: el modelo y los tokens de la corrida. */
  corrida?: { modelo: string; tokensEntrada: number; tokensSalida: number; observaciones: string[]; documentosOmitidos: string[] };
  /** Cuando guarda una corrida de Hugo: solo si sigue armando. Con `corrida`, solo si es esa. */
  soloSiArma?: { corrida?: Date };
};

/**
 * Guarda el presupuesto y el cronograma si nadie los cambió desde que se
 * leyeron: una edición del equipo y una corrida de Hugo no se pisan. Devuelve
 * la versión nueva, o `guardado: false` si alguien guardó en el medio y hay
 * que volver a leer.
 */
export async function guardarPresupuesto({ proyectoId, presupuesto, cronograma, version, editadoPor, corrida, soloSiArma }: Guardado) {
  // Hugo terminó su corrida. Un guardado del equipo no cambia el estado: si
  // Hugo sigue armando, sigue armando, y al terminar respeta lo que el equipo cambió.
  const cambios = {
    presupuesto,
    cronograma,
    ...(editadoPor ? { editadoPor } : { estado: "listo" as const, error: null, finalizadoEn: new Date() }),
    ...corrida,
  };

  const [actualizado] = await db
    .update(presupuestos)
    .set({ ...cambios, version: sql`${presupuestos.version} + 1` })
    .where(and(eq(presupuestos.proyectoId, proyectoId), eq(presupuestos.version, version), soloSiArma && armandoEnCorrida(proyectoId, soloSiArma.corrida)))
    .returning({ version: presupuestos.version });
  if (actualizado) return { guardado: true as const, version: actualizado.version };
  // Una corrida siempre tiene fila: se creó al pedirla.
  if (version !== 0 || soloSiArma) return { guardado: false as const };

  // Es el primero del proyecto. Si otro lo creó en el medio, choca con el índice único y no se guarda.
  const [creado] = await db
    .insert(presupuestos)
    .values({ proyectoId, ...cambios, version: 1 })
    .onConflictDoNothing({ target: presupuestos.proyectoId })
    .returning({ version: presupuestos.version });
  return creado ? { guardado: true as const, version: creado.version } : { guardado: false as const };
}
