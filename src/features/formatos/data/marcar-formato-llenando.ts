import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/**
 * Hugo empezó a llenar el formato. Devuelve el momento, que identifica la
 * corrida (nadie más toca la fila mientras se llena), o null si el equipo la
 * detuvo antes de empezar.
 */
export async function marcarFormatoLlenando({ proyectoId, formato }: { proyectoId: string; formato: string }) {
  const [marcado] = await db
    .update(formatosLlenados)
    .set({ estado: "llenando", error: null, updatedAt: new Date() })
    .where(
      and(
        eq(formatosLlenados.proyectoId, proyectoId),
        eq(formatosLlenados.formato, formato),
        inArray(formatosLlenados.estado, ["pendiente", "llenando"]),
      ),
    )
    .returning({ corrida: formatosLlenados.updatedAt });
  return marcado?.corrida ?? null;
}
