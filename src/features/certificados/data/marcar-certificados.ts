import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/**
 * Hugo empezó a redactar estos documentos, o no pudo. Si uno ya tenía un
 * documento de antes, se queda en el expediente. Solo toca los que están en
 * cola o redactándose. Devuelve el momento, que identifica la corrida (nadie
 * más toca la fila mientras se redacta), o null si no quedaba ninguno.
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
  if (ids.length === 0) return null;
  const ahora = new Date();
  const marcados = await db
    .update(certificados)
    .set({ estado, error, updatedAt: ahora, ...(estado === "fallido" ? { finalizadoEn: ahora } : {}) })
    .where(
      and(eq(certificados.proyectoId, proyectoId), inArray(certificados.id, [...ids]), inArray(certificados.estado, ["pendiente", "redactando"])),
    )
    .returning({ id: certificados.id });
  return marcados.length > 0 ? ahora : null;
}
