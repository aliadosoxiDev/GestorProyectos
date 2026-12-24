import "server-only";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive, documentos } from "@/db/schema";

/** La carpeta de Drive vinculada al proyecto con cuántos documentos vigentes trajo, o null si no tiene. */
export async function obtenerCarpetaDrive(proyectoId: string) {
  const [carpeta, [{ documentos: n }]] = await Promise.all([
    db.query.carpetasDrive.findFirst({ where: eq(carpetasDrive.proyectoId, proyectoId) }),
    db
      .select({ documentos: count() })
      .from(documentos)
      .where(and(eq(documentos.proyectoId, proyectoId), eq(documentos.origen, "drive"), isNull(documentos.eliminadoEn))),
  ]);
  return carpeta ? { ...carpeta, documentos: n } : null;
}
