import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { evaluaciones, formulaciones, ideaciones, proyectos } from "@/db/schema";

/**
 * Lo que el asistente necesita del proyecto: sus datos básicos, los
 * documentos con su texto extraído (si ya están subidos) y el estado más
 * reciente de ideación, evaluación y formulación si existen. Null si no existe.
 */
export async function obtenerContexto(proyectoId: string) {
  const proyecto = await db.query.proyectos.findFirst({
    where: eq(proyectos.id, proyectoId),
    columns: {
      id: true,
      nombre: true,
      entidad: true,
      contribuyente: true,
      origen: true,
      formuladoPor: true,
      descripcion: true,
      municipios: true,
      departamento: true,
      estado: true,
      modalidad: true,
      opcion: true,
      fase: true,
      lineaInversion: true,
      tipoIntervencion: true,
      tipologia: true,
      bpin: true,
    },
    with: {
      documentos: {
        orderBy: (d, { asc }) => [asc(d.createdAt)],
        columns: { id: true, nombre: true, mimeType: true, storagePath: true, tamanoBytes: true },
        with: { texto: { columns: { version: true, estado: true, paginas: true, texto: true, sha256: true } } },
      },
      ideaciones: {
        orderBy: [desc(ideaciones.createdAt)],
        limit: 1,
        columns: {
          estado: true,
          indicaciones: true,
          preguntas: true,
          respuestas: true,
          perfil: true,
          validacion: true,
          rondas: true,
          error: true,
        },
      },
      evaluaciones: {
        orderBy: [desc(evaluaciones.createdAt)],
        limit: 1,
        columns: {
          estado: true,
          resumen: true,
          riesgos: true,
          comentarioRevision: true,
          error: true,
        },
        with: {
          resultados: {
            columns: {
              codigo: true,
              nombre: true,
              obligatorio: true,
              veredicto: true,
              justificacion: true,
              accionRequerida: true,
            },
          },
        },
      },
      formulaciones: {
        orderBy: [desc(formulaciones.createdAt)],
        limit: 1,
        columns: {
          estado: true,
          indicaciones: true,
          documento: true,
          validacion: true,
          rondas: true,
          comentarioRevision: true,
          error: true,
        },
      },
    },
  });
  return proyecto ?? null;
}

export type ContextoProyecto = NonNullable<Awaited<ReturnType<typeof obtenerContexto>>>;
