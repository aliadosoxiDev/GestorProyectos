import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { certificados, planesCertificados } from "@/db/schema";
import { DETENIDO_POR_EL_EQUIPO } from "@/lib/detencion";

/** Detiene el plan y los documentos en cola o en curso. Los que ya están listos no cambian. Devuelve si había algo. */
export async function detenerPaquete(proyectoId: string) {
  const cambio = { estado: "fallido" as const, error: DETENIDO_POR_EL_EQUIPO, finalizadoEn: new Date() };
  return db.transaction(async (tx) => {
    const plan = await tx
      .update(planesCertificados)
      .set(cambio)
      .where(and(eq(planesCertificados.proyectoId, proyectoId), inArray(planesCertificados.estado, ["pendiente", "redactando"])))
      .returning({ id: planesCertificados.id });
    const documentos = await tx
      .update(certificados)
      .set(cambio)
      .where(and(eq(certificados.proyectoId, proyectoId), inArray(certificados.estado, ["pendiente", "redactando"])))
      .returning({ id: certificados.id });
    return plan.length + documentos.length > 0;
  });
}
