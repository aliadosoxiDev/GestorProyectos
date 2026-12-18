import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/**
 * Deja en pendiente los certificados que Hugo va a redactar, con las
 * indicaciones del equipo. Si uno ya tenía documento, lo conserva hasta que el
 * nuevo lo reemplace.
 */
export async function prepararCertificados({ proyectoId, tipos, indicaciones }: { proyectoId: string; tipos: readonly string[]; indicaciones: string | null }) {
  if (tipos.length === 0) return;
  await db
    .insert(certificados)
    .values(tipos.map((tipo) => ({ proyectoId, tipo, indicaciones })))
    .onConflictDoUpdate({
      target: [certificados.proyectoId, certificados.tipo],
      set: { estado: "pendiente", indicaciones, error: null, finalizadoEn: null, updatedAt: sql`now()` },
    });
}
