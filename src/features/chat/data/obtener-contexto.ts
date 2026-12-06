import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/**
 * Lo que el asistente necesita del proyecto: sus datos básicos y los
 * documentos con su texto extraído, si ya está guardado. El archivo sigue en
 * Storage. Null si no existe.
 */
export async function obtenerContexto(proyectoId: string) {
  const proyecto = await db.query.proyectos.findFirst({
    where: eq(proyectos.id, proyectoId),
    columns: { id: true, nombre: true, entidad: true, contribuyente: true, origen: true, formuladoPor: true, descripcion: true, municipios: true, departamento: true, estado: true, modalidad: true, opcion: true, fase: true, lineaInversion: true, tipoIntervencion: true, tipologia: true, bpin: true },
    with: {
      documentos: {
        orderBy: (d, { asc }) => [asc(d.createdAt)],
        columns: { id: true, nombre: true, mimeType: true, storagePath: true, tamanoBytes: true },
        with: { texto: { columns: { version: true, estado: true, paginas: true, texto: true, sha256: true } } },
      },
    },
  });
  return proyecto ?? null;
}

export type ContextoProyecto = NonNullable<Awaited<ReturnType<typeof obtenerContexto>>>;
