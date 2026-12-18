import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/** El certificado no se pudo redactar. Si ya tenía un documento de antes, se queda en el expediente. */
export async function marcarCertificadoFallido({ proyectoId, tipo, error }: { proyectoId: string; tipo: string; error: string }) {
  await db
    .update(certificados)
    .set({ estado: "fallido", error, finalizadoEn: new Date() })
    .where(and(eq(certificados.proyectoId, proyectoId), eq(certificados.tipo, tipo)));
}
