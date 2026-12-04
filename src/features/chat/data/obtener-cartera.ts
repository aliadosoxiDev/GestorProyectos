import "server-only";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { proyectos } from "@/db/schema";

/**
 * Proyectos que entran en el resumen de cartera. Con más, el resumen crecería
 * sin tope en cada turno: el chat lo dice y pide filtrar.
 */
export const MAX_PROYECTOS_CARTERA = 150;

/**
 * Estados con dictamen vigente: la rechazada por la persona no cuenta, como
 * en el tablero, y las que corren o fallaron todavía no tienen dictamen.
 */
export const ESTADOS_EVALUACION_VIGENTE = ["esperando_revision", "aprobada"] as const;

/**
 * Lo que el chat de cartera sabe de cada proyecto: datos básicos, nombres de
 * sus documentos y los veredictos de la última evaluación con dictamen
 * vigente (la rechazada por la persona no cuenta, como en el tablero). El
 * detalle de un proyecto se lee con la herramienta `consultarProyecto`.
 */
export async function obtenerCartera() {
  return db.query.proyectos.findMany({
    orderBy: [desc(proyectos.updatedAt)],
    limit: MAX_PROYECTOS_CARTERA + 1,
    columns: {
      id: true,
      nombre: true,
      entidad: true,
      municipio: true,
      departamento: true,
      estado: true,
      modalidad: true,
      lineaInversion: true,
      bpin: true,
      createdAt: true,
      updatedAt: true,
    },
    with: {
      documentos: { orderBy: (d, { asc }) => [asc(d.createdAt)], columns: { nombre: true } },
      evaluaciones: {
        where: (e, { inArray }) => inArray(e.estado, [...ESTADOS_EVALUACION_VIGENTE]),
        orderBy: (e, { desc }) => [desc(e.createdAt)],
        limit: 1,
        columns: { estado: true, createdAt: true },
        with: { resultados: { columns: { veredicto: true } } },
      },
    },
  });
}

export type ProyectoCartera = Awaited<ReturnType<typeof obtenerCartera>>[number];
