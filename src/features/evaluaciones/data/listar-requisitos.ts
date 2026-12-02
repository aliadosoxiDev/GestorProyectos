import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { requisitos, type Modalidad } from "@/db/schema";

/** Catálogo activo de requisitos de una modalidad, en el orden de la matriz. */
export async function listarRequisitos(modalidad: Modalidad) {
  return db.query.requisitos.findMany({
    where: and(eq(requisitos.modalidad, modalidad), eq(requisitos.activo, true)),
    columns: { id: true, codigo: true, nombre: true, categoria: true, obligatorio: true, responsable: true },
    orderBy: [asc(requisitos.orden), asc(requisitos.codigo)],
  });
}
