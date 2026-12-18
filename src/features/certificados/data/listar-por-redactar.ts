import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { certificados } from "@/db/schema";

/** Los documentos del paquete que esperan a Hugo. */
export async function listarPorRedactar(proyectoId: string) {
  return db
    .select({ id: certificados.id, tipo: certificados.tipo })
    .from(certificados)
    .where(and(eq(certificados.proyectoId, proyectoId), eq(certificados.descartado, false), eq(certificados.estado, "pendiente")));
}
