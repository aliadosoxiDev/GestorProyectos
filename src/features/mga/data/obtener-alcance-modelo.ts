import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { alcances, cambiosAlcance } from "@/db/schema";
import type { AlcanceModelo } from "../domain/alcance-modelo";

/** Las sedes del alcance que confirmó el equipo, para contar metas. Null si no hay. */
export async function obtenerAlcanceModelo(proyectoId: string): Promise<AlcanceModelo | null> {
  const [[alcance], [ultimo]] = await Promise.all([
    db.select({ activos: alcances.activos }).from(alcances).where(eq(alcances.proyectoId, proyectoId)),
    db
      .select({ por: cambiosAlcance.resueltoPor })
      .from(cambiosAlcance)
      .where(and(eq(cambiosAlcance.proyectoId, proyectoId), eq(cambiosAlcance.estado, "confirmado")))
      .orderBy(desc(cambiosAlcance.resueltoEn))
      .limit(1),
  ]);
  return alcance && alcance.activos.length > 0 ? { activos: alcance.activos, confirmo: ultimo?.por ?? "" } : null;
}
