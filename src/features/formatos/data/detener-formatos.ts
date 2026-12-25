import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";

/** Detiene los formatos en cola o llenándose. Los listos no cambian. Devuelve si había alguno. */
export async function detenerFormatosDe(proyectoId: string) {
  const detenidos = await db
    .update(formatosLlenados)
    .set({ estado: "fallido", error: DETENIDO_POR_EL_EQUIPO, finalizadoEn: new Date() })
    .where(and(eq(formatosLlenados.proyectoId, proyectoId), inArray(formatosLlenados.estado, ["pendiente", "llenando"])))
    .returning({ id: formatosLlenados.id });
  return detenidos.length > 0;
}
