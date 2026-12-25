import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { planesCertificados } from "@/db/schema";

/**
 * Hugo empezó a preparar el paquete, o no pudo. Si falla, el anexo de antes se
 * conserva. Devuelve el momento, que identifica la corrida, o null si el plan
 * ya no estaba en proceso.
 */
export async function marcarPlanCertificados({ proyectoId, estado, error = null }: { proyectoId: string; estado: "redactando" | "fallido"; error?: string | null }) {
  const ahora = new Date();
  const marcados = await db
    .update(planesCertificados)
    .set({ estado, error, updatedAt: ahora, ...(estado === "fallido" ? { finalizadoEn: ahora } : {}) })
    .where(and(eq(planesCertificados.proyectoId, proyectoId), inArray(planesCertificados.estado, ["pendiente", "redactando"])))
    .returning({ id: planesCertificados.id });
  return marcados.length > 0 ? ahora : null;
}
