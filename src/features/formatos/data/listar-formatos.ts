import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { formatosLlenados } from "@/db/schema";

/** Los formatos del proyecto con el documento que dejaron en el expediente. */
export async function listarFormatos(proyectoId: string) {
  const filas = await db.query.formatosLlenados.findMany({
    where: eq(formatosLlenados.proyectoId, proyectoId),
    orderBy: [asc(formatosLlenados.createdAt)],
    with: {
      documento: {
        columns: { id: true, nombre: true, eliminadoEn: true },
        with: { versionActual: { columns: { mimeType: true, tamanoBytes: true } } },
      },
    },
  });
  // Un documento que alguien quitó del expediente ya no es del formato.
  return filas.map(({ documento, ...f }) => ({
    ...f,
    documento:
      documento && !documento.eliminadoEn && documento.versionActual
        ? { id: documento.id, nombre: documento.nombre, ...documento.versionActual }
        : null,
  }));
}
