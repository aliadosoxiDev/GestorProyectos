import "server-only";
import { and, eq, exists, or } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, proyectos } from "@/db/schema";

/**
 * Condición para cambiar la ficha en su sitio: la idea sigue en revisión o, si
 * lo único que cambia es el nombre, ya se aprobó y el proyecto sigue en
 * Ideación. Cualquier otro cambio en una idea aprobada pide otra versión.
 */
export function ideaEditable(soloNombre: boolean) {
  const enRevision = eq(ideaciones.estado, "esperando_revision");
  if (!soloNombre) return enRevision;
  const enIdeacion = exists(
    db.select({ id: proyectos.id }).from(proyectos).where(and(eq(proyectos.id, ideaciones.proyectoId), eq(proyectos.estado, "ideacion"))),
  );
  return or(enRevision, and(eq(ideaciones.estado, "aprobada"), enIdeacion));
}
