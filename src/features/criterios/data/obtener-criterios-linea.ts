import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { criteriosLinea, type LineaInversion } from "@/db/schema";

/** Los criterios aprobados de una línea, o null si todavía no tiene. */
export async function obtenerCriteriosLinea(linea: LineaInversion) {
  const [fila] = await db.select().from(criteriosLinea).where(eq(criteriosLinea.linea, linea));
  return fila ?? null;
}
