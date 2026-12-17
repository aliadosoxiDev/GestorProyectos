import "server-only";
import { lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { presupuestos } from "@/db/schema";
import { MINUTOS_ARMADO_VENCIDO } from "../domain/estado";

/**
 * Deja el presupuesto en `armando` antes de pedírselo a Hugo, para que la
 * página lo muestre de una vez y un segundo clic no encole otra corrida.
 * Devuelve false si ya hay una corrida en curso. Una que pasó del tope se
 * da por perdida (ver `armadoVencido`).
 */
export async function solicitarArmado(proyectoId: string) {
  const vencido = sql`now() - make_interval(mins => ${MINUTOS_ARMADO_VENCIDO})`;
  const [fila] = await db
    .insert(presupuestos)
    .values({ proyectoId, estado: "armando", armandoDesde: sql`now()` })
    .onConflictDoUpdate({
      target: presupuestos.proyectoId,
      set: { estado: "armando", error: null, armandoDesde: sql`now()`, updatedAt: sql`now()` },
      setWhere: or(
        ne(presupuestos.estado, "armando"),
        lt(sql`coalesce(${presupuestos.armandoDesde}, ${presupuestos.updatedAt})`, vencido),
      ),
    })
    .returning({ id: presupuestos.id });
  return Boolean(fila);
}
