import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { carpetasDrive, type EstadoCarpetaDrive } from "@/db/schema";

/**
 * Cambia el estado de la carpeta (pausarla, reanudarla). Devuelve false si no
 * hay carpeta. Al reanudar se borra el error anterior: si la revisión vuelve a
 * fallar igual, la tarjeta tiene que notar que terminó.
 */
export async function cambiarEstadoCarpetaDrive(proyectoId: string, estado: EstadoCarpetaDrive) {
  const filas = await db.update(carpetasDrive).set({ estado, ...(estado === "activa" ? { ultimoError: null } : {}) }).where(eq(carpetasDrive.proyectoId, proyectoId)).returning({ id: carpetasDrive.id });
  return filas.length > 0;
}
