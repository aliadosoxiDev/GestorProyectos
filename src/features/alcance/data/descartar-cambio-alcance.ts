import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { cambiosAlcance } from "@/db/schema";

/** Descarta un cambio pendiente. Devuelve false si ya estaba resuelto. */
export async function descartarCambioAlcance({ proyectoId, cambioId, usuario }: { proyectoId: string; cambioId: string; usuario: { id: string; nombre: string } }): Promise<boolean> {
  const filas = await db
    .update(cambiosAlcance)
    .set({ estado: "descartado", resueltoPor: usuario.id, resueltoPorNombre: usuario.nombre, resueltoEn: new Date() })
    .where(and(eq(cambiosAlcance.id, cambioId), eq(cambiosAlcance.proyectoId, proyectoId), eq(cambiosAlcance.estado, "pendiente")))
    .returning({ id: cambiosAlcance.id });
  return filas.length > 0;
}
