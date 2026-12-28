import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { sumarIndicacion } from "./sumar-indicacion";
import { certificados } from "@/db/schema";

/**
 * Deja en cola un documento del paquete para rehacerlo. El `cambio` que pide el
 * equipo se suma a las indicaciones que ya tenía. Null si no es del proyecto o el equipo lo quitó.
 */
export async function encolarCertificado({ proyectoId, id, cambio }: { proyectoId: string; id: string; cambio?: string }) {
  const [fila] = await db
    .update(certificados)
    .set({ estado: "pendiente", error: null, finalizadoEn: null, updatedAt: sql`now()`, ...(cambio ? { indicaciones: sumarIndicacion(certificados.indicaciones, cambio) } : {}) })
    .where(and(eq(certificados.proyectoId, proyectoId), eq(certificados.id, id), eq(certificados.descartado, false)))
    .returning({ id: certificados.id, tipo: certificados.tipo });
  return fila ?? null;
}
