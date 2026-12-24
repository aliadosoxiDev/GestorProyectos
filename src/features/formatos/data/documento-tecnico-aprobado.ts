import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/** Si el equipo ya aprobó alguna versión del documento técnico. */
export async function documentoTecnicoAprobado(proyectoId: string): Promise<boolean> {
  const fila = await db.query.formulaciones.findFirst({
    where: and(eq(formulaciones.proyectoId, proyectoId), eq(formulaciones.estado, "aprobada")),
    columns: { id: true },
  });
  return Boolean(fila);
}
