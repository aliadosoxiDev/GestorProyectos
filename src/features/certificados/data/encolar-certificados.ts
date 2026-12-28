import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/** Deja en cola varios documentos del paquete, sin cambiar sus indicaciones. Omite los que el equipo quitó. */
export async function encolarCertificados({ proyectoId, ids }: { proyectoId: string; ids: readonly string[] }) {
  if (ids.length === 0) return [];
  return db
    .update(certificados)
    .set({ estado: "pendiente", error: null, finalizadoEn: null, updatedAt: sql`now()` })
    .where(and(eq(certificados.proyectoId, proyectoId), inArray(certificados.id, [...ids]), eq(certificados.descartado, false)))
    .returning({ id: certificados.id });
}
