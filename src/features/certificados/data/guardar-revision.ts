import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { planesCertificados, type RevisionPaquete } from "@/db/schema";

/** Una revisión tardía no puede reemplazar la de otro plan. */
export async function guardarRevision(proyectoId: string, revision: RevisionPaquete, actualizado: Date) {
  await db.update(planesCertificados).set({ revision }).where(and(eq(planesCertificados.proyectoId, proyectoId), eq(planesCertificados.updatedAt, actualizado)));
}
