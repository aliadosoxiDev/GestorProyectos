import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/** Los formatos del proyecto con el documento que dejaron en el expediente. */
export async function listarFormatos(proyectoId: string) {
  return db.query.formatosLlenados.findMany({
    where: eq(formatosLlenados.proyectoId, proyectoId),
    orderBy: [asc(formatosLlenados.createdAt)],
    with: { documento: { columns: { id: true, nombre: true, mimeType: true, tamanoBytes: true } } },
  });
}
