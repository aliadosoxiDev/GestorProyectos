import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { novedadesVistas } from "@/db/schema";

/** Número de la última publicación que vio la persona, o null si nunca cerró el aviso. */
export async function obtenerUltimaVista(usuarioId: string): Promise<number | null> {
  const fila = await db.query.novedadesVistas.findFirst({
    columns: { ultima: true },
    where: eq(novedadesVistas.usuarioId, usuarioId),
  });
  return fila?.ultima ?? null;
}
