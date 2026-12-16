import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive } from "@/db/schema";

/** Proyectos con carpeta activa: los que revisa la sincronización programada. */
export async function listarCarpetasDriveActivas() {
  return db.select({ proyectoId: carpetasDrive.proyectoId }).from(carpetasDrive).where(eq(carpetasDrive.estado, "activa"));
}
