import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/**
 * Hugo empezó a redactar estos documentos, o no pudo. Si uno ya tenía un
 * documento de antes, se queda en el expediente.
 */
export async function marcarCertificados({
  proyectoId,
  ids,
  estado,
  error = null,
}: {
  proyectoId: string;
  ids: readonly string[];
  estado: "redactando" | "fallido";
  error?: string | null;
}) {
  if (ids.length === 0) return;
  await db
    .update(certificados)
    .set({ estado, error, ...(estado === "fallido" ? { finalizadoEn: new Date() } : {}) })
    .where(and(eq(certificados.proyectoId, proyectoId), inArray(certificados.id, [...ids])));
}
