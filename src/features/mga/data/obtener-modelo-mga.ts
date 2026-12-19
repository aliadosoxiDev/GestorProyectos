import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { modelosMga } from "@/db/schema";

/** El modelo MGA vigente del proyecto. Null si todavía no se ha armado. */
export async function obtenerModeloMga(proyectoId: string) {
  const fila = await db.query.modelosMga.findFirst({ where: eq(modelosMga.proyectoId, proyectoId) });
  return fila ?? null;
}
