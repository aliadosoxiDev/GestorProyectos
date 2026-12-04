import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";
import type { DatosRequisito } from "../schemas";

/**
 * Cambia los datos de un requisito. Las evaluaciones ya hechas guardan su
 * propia copia del código y el nombre, así que no cambian.
 */
export async function actualizarRequisito(id: string, datos: DatosRequisito) {
  const [fila] = await db.update(requisitos).set(datos).where(eq(requisitos.id, id)).returning({ id: requisitos.id });
  return fila ?? null;
}
