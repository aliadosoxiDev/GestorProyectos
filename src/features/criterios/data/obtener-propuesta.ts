import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios } from "@/db/schema";

export async function obtenerPropuesta(id: string) {
  const [fila] = await db.select().from(propuestasCriterios).where(eq(propuestasCriterios.id, id));
  return fila ?? null;
}
