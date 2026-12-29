import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { certificados, planesCertificados, type FichaMaestra, type PropuestaCertificado } from "@/db/schema";
import { ESPERA_A_CLAUDE } from "../domain/entrega";

/**
 * La selección reemplaza la cola, conservando los Word y sus versiones anteriores.
 * Con `enClaude` los documentos no entran a la cola de Hugo: esperan a que lleguen por el conector.
 */
export async function aprobarPlan(proyectoId: string, actualizado: Date, fichaMaestra: FichaMaestra, filas: PropuestaCertificado[], enClaude = false) {
  const cola = enClaude ? { estado: "fallido" as const, error: ESPERA_A_CLAUDE } : { estado: "pendiente" as const, error: null };
  return db.transaction(async tx => {
    const [plan] = await tx.update(planesCertificados)
      .set({ fichaMaestra, revision: null })
      .where(and(eq(planesCertificados.proyectoId, proyectoId), eq(planesCertificados.estado, "listo"),
        eq(planesCertificados.updatedAt, actualizado), sql`${planesCertificados.fichaMaestra}->'seleccion'->'aprobadas' is null`))
      .returning({ indicaciones: planesCertificados.indicaciones });
    if (!plan) throw new Error("La propuesta cambió. Actualiza la página.");
    await tx.update(certificados).set({ descartado: true, estado: "fallido", error: "Fuera del plan vigente. Vuelve a redactar si lo incluyes." })
      .where(eq(certificados.proyectoId, proyectoId));
    return tx.insert(certificados)
      .values(filas.map(f => ({ ...f, ...cola, proyectoId, indicaciones: plan.indicaciones })))
      .onConflictDoUpdate({
        target: [certificados.proyectoId, certificados.tipo, certificados.ambito],
        set: { ...cola, descartado: false, motivo: sql`excluded.motivo`, indicaciones: plan.indicaciones,
          pendientes: [], finalizadoEn: null, updatedAt: sql`now()` },
      }).returning({ id: certificados.id });
  });
}
