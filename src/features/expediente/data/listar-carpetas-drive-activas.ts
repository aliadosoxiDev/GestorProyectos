import "server-only";
import { ne } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive } from "@/db/schema";

/**
 * Proyectos cuya carpeta revisa la sincronización programada: todas menos las
 * pausadas. Las que perdieron el acceso también, para que se recuperen solas
 * cuando las vuelvan a compartir.
 */
export async function listarCarpetasDriveActivas() {
  return db.select({ proyectoId: carpetasDrive.proyectoId }).from(carpetasDrive).where(ne(carpetasDrive.estado, "pausada"));
}
