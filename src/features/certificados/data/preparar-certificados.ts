import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados, planesCertificados } from "@/db/schema";

/**
 * Deja en cola el paquete del proyecto: el plan, que Hugo vuelve a preparar,
 * los documentos que van siempre y los que ya estaban en el paquete, con las
 * indicaciones del equipo. Los que el equipo quitó no se tocan. Si uno ya
 * tenía documento, lo conserva hasta que el nuevo lo reemplace.
 */
export async function prepararCertificados({ proyectoId, fijos, indicaciones, soloPlan }: { soloPlan?: boolean; proyectoId: string; fijos: readonly string[]; indicaciones: string | null }) {
  await db.transaction(async (tx) => {
    await tx
      .insert(planesCertificados)
      .values({ proyectoId, indicaciones })
      .onConflictDoUpdate({
        target: planesCertificados.proyectoId,
        set: { estado: "pendiente", anexo: null, fichaMaestra: null, revision: null, resumen: null, avisos: [], indicaciones, error: null, finalizadoEn: null, updatedAt: sql`now()` },
      });
    if (soloPlan) return;
    if (fijos.length > 0) {
      await tx
        .insert(certificados)
        .values(fijos.map((tipo) => ({ proyectoId, tipo, ambito: "", indicaciones })))
        .onConflictDoNothing();
    }
    await tx
      .update(certificados)
      .set({ estado: "pendiente", indicaciones, error: null, finalizadoEn: null, updatedAt: sql`now()` })
      .where(and(eq(certificados.proyectoId, proyectoId), eq(certificados.descartado, false)));
  });
}
