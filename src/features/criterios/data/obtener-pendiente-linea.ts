import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios, type LineaInversion } from "@/db/schema";

/** La propuesta pendiente de revisión de una línea, sin contar `excepto` (la que se está armando). */
export async function obtenerPendienteLinea(linea: LineaInversion, excepto: string) {
  const [fila] = await db
    .select()
    .from(propuestasCriterios)
    .where(and(eq(propuestasCriterios.linea, linea), eq(propuestasCriterios.estado, "pendiente"), ne(propuestasCriterios.id, excepto)))
    .orderBy(desc(propuestasCriterios.createdAt))
    .limit(1);
  return fila ?? null;
}
