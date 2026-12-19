import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { versionesModeloMga } from "@/db/schema";

/** Las fotos del modelo del proyecto, la más reciente primero, sin el modelo. */
export async function listarVersionesModeloMga(proyectoId: string) {
  return db
    .select({ id: versionesModeloMga.id, motivo: versionesModeloMga.motivo, version: versionesModeloMga.version, creadaEn: versionesModeloMga.creadaEn })
    .from(versionesModeloMga)
    .where(eq(versionesModeloMga.proyectoId, proyectoId))
    .orderBy(desc(versionesModeloMga.creadaEn));
}
