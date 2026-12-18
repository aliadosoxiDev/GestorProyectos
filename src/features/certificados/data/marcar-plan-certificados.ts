import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { planesCertificados } from "@/db/schema";

/** Hugo empezó a preparar el paquete, o no pudo. Si falla, el anexo de antes se conserva. */
export async function marcarPlanCertificados({ proyectoId, estado, error = null }: { proyectoId: string; estado: "redactando" | "fallido"; error?: string | null }) {
  await db
    .update(planesCertificados)
    .set({ estado, error, ...(estado === "fallido" ? { finalizadoEn: new Date() } : {}) })
    .where(eq(planesCertificados.proyectoId, proyectoId));
}
