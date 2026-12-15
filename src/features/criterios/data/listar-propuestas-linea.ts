import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios, type LineaInversion } from "@/db/schema";

/** Las propuestas de una línea, de la más reciente a la más antigua. */
export async function listarPropuestasLinea(linea: LineaInversion, limite = 30) {
  return db
    .select()
    .from(propuestasCriterios)
    .where(eq(propuestasCriterios.linea, linea))
    .orderBy(desc(propuestasCriterios.createdAt))
    .limit(limite);
}
