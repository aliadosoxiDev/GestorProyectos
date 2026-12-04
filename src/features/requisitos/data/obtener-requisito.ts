import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { requisitos } from "@/db/schema";

/** La lista a la que pertenece un requisito, o undefined si no existe. */
export async function obtenerRequisito(id: string) {
  return db.query.requisitos.findFirst({
    columns: { id: true, modalidad: true, opcion: true, fase: true },
    where: eq(requisitos.id, id),
  });
}
