import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { cambiosAlcance, proyectos } from "@/db/schema";

type Propuesta = Pick<typeof cambiosAlcance.$inferInsert, "proyectoId" | "origen" | "motivo" | "fuente" | "diferencia" | "avisos" | "revisionBase" | "propuestoPor">;

/**
 * Deja el cambio pendiente de confirmar. El mismo cambio pedido dos veces (un
 * reintento de Claude o de Inngest) no se repite, solo se pone al día. El candado sobre el proyecto
 * ordena dos pedidos que llegan a la vez.
 */
export async function proponerCambioAlcance(propuesta: Propuesta): Promise<{ id: string; yaEstaba: boolean }> {
  return db.transaction(async (tx) => {
    await tx.select({ id: proyectos.id }).from(proyectos).where(eq(proyectos.id, propuesta.proyectoId)).for("update");
    const [igual] = await tx
      .select({ id: cambiosAlcance.id })
      .from(cambiosAlcance)
      .where(
        and(
          eq(cambiosAlcance.proyectoId, propuesta.proyectoId),
          eq(cambiosAlcance.estado, "pendiente"),
          sql`${cambiosAlcance.diferencia} = ${JSON.stringify(propuesta.diferencia)}::jsonb`,
        ),
      )
      .limit(1);
    if (igual) await tx.update(cambiosAlcance).set({ revisionBase: propuesta.revisionBase }).where(eq(cambiosAlcance.id, igual.id));
    if (igual) return { id: igual.id, yaEstaba: true };
    const [nueva] = await tx.insert(cambiosAlcance).values(propuesta).returning({ id: cambiosAlcance.id });
    return { id: nueva.id, yaEstaba: false };
  });
}
