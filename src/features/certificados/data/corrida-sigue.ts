import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { certificados, planesCertificados } from "@/db/schema";

/** Las filas que sigue redactando esa corrida (ver `marcarCertificados`). */
export const certificadosEnCorrida = ({ proyectoId, ids, corrida }: { proyectoId: string; ids: readonly string[]; corrida: Date }) =>
  and(
    eq(certificados.proyectoId, proyectoId),
    inArray(certificados.id, [...ids]),
    eq(certificados.estado, "redactando"),
    eq(certificados.updatedAt, corrida),
  );

/** El plan mientras lo prepara esa corrida (ver `marcarPlanCertificados`). */
export const planEnCorrida = ({ proyectoId, corrida }: { proyectoId: string; corrida: Date }) =>
  and(eq(planesCertificados.proyectoId, proyectoId), eq(planesCertificados.estado, "redactando"), eq(planesCertificados.updatedAt, corrida));

/** Si esa corrida sigue redactando alguno de los documentos: nadie la detuvo ni se pidió otra. */
export async function certificadosSiguen(corrida: Parameters<typeof certificadosEnCorrida>[0]) {
  return (await db.select({ id: certificados.id }).from(certificados).where(certificadosEnCorrida(corrida))).length > 0;
}

/** Si esa corrida sigue preparando el plan. */
export async function planSigue(corrida: Parameters<typeof planEnCorrida>[0]) {
  return (await db.select({ id: planesCertificados.id }).from(planesCertificados).where(planEnCorrida(corrida))).length > 0;
}
