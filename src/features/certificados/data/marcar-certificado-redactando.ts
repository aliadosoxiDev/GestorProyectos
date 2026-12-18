import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

export async function marcarCertificadoRedactando({ proyectoId, tipo }: { proyectoId: string; tipo: string }) {
  await db
    .update(certificados)
    .set({ estado: "redactando", error: null })
    .where(and(eq(certificados.proyectoId, proyectoId), eq(certificados.tipo, tipo)));
}
