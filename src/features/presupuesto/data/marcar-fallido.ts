import "server-only";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";
import { armandoEnCorrida } from "./condicion-corrida";

/**
 * Hugo no pudo armar el presupuesto o lo detuvieron: queda el error y lo que
 * había antes sigue igual. Solo toca una corrida en curso, y con `corrida` solo
 * esa. Devuelve la que marcó, o null si ya no estaba armando.
 */
export async function marcarFallido({ proyectoId, error, corrida }: { proyectoId: string; error: string; corrida?: Date }) {
  const [marcado] = await db
    .update(presupuestos)
    .set({ estado: "fallido", error, finalizadoEn: new Date() })
    .where(armandoEnCorrida(proyectoId, corrida))
    .returning({ corrida: presupuestos.armandoDesde });
  return marcado ?? null;
}
