import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/** Hugo empezó a llenar el formato. */
export async function marcarFormatoLlenando({ proyectoId, formato }: { proyectoId: string; formato: string }) {
  await db
    .update(formatosLlenados)
    .set({ estado: "llenando", error: null })
    .where(and(eq(formatosLlenados.proyectoId, proyectoId), eq(formatosLlenados.formato, formato)));
}
