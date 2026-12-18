import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/**
 * El equipo quita un documento del paquete, o lo devuelve. Solo los que Hugo
 * propone: los fijos van siempre. Su Word se queda en el expediente. Devuelve
 * si cambió alguno.
 */
export async function descartarCertificado({ proyectoId, id, descartado, tipos }: { proyectoId: string; id: string; descartado: boolean; tipos: readonly string[] }) {
  const filas = await db
    .update(certificados)
    .set({ descartado, updatedAt: sql`now()` })
    .where(and(eq(certificados.proyectoId, proyectoId), eq(certificados.id, id), inArray(certificados.tipo, [...tipos])))
    .returning({ id: certificados.id });
  return filas.length > 0;
}
