import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/** El formato no se pudo llenar. Si ya tenía un documento de antes, se queda en el expediente. */
export async function marcarFormatoFallido({ proyectoId, formato, error }: { proyectoId: string; formato: string; error: string }) {
  await db
    .update(formatosLlenados)
    .set({ estado: "fallido", error, finalizadoEn: new Date() })
    .where(and(eq(formatosLlenados.proyectoId, proyectoId), eq(formatosLlenados.formato, formato)));
}
