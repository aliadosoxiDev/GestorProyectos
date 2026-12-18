import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/**
 * El equipo agrega un documento al paquete (un alcalde, una cotización) y
 * queda en cola. Si lo había quitado antes, vuelve con su documento.
 */
export async function agregarCertificado({ proyectoId, tipo, ambito, indicaciones }: { proyectoId: string; tipo: string; ambito: string; indicaciones: string | null }) {
  const [fila] = await db
    .insert(certificados)
    .values({ proyectoId, tipo, ambito, motivo: "Lo agregó el equipo.", indicaciones })
    .onConflictDoUpdate({
      target: [certificados.proyectoId, certificados.tipo, certificados.ambito],
      set: { descartado: false, estado: "pendiente", error: null, finalizadoEn: null, updatedAt: sql`now()` },
    })
    .returning({ id: certificados.id, tipo: certificados.tipo });
  return fila;
}
