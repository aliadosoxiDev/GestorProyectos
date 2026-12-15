import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { criteriosLinea, propuestasCriterios } from "@/db/schema";

export type ResultadoAprobacion = "aprobada" | "no_pendiente" | "desactualizada";

/**
 * Pasa a los criterios de la línea lo que el equipo aprobó (con sus
 * correcciones en `contenido`). Si los criterios cambiaron después de que Hugo
 * hizo la propuesta, no se aprueba: pisaría esa edición.
 */
export async function aprobarPropuesta({
  id,
  contenido,
  revisadoPor,
}: {
  id: string;
  contenido: string;
  revisadoPor: string;
}): Promise<ResultadoAprobacion> {
  return db.transaction(async (tx) => {
    const [propuesta] = await tx
      .select()
      .from(propuestasCriterios)
      .where(eq(propuestasCriterios.id, id))
      .for("update");
    if (!propuesta || propuesta.estado !== "pendiente") return "no_pendiente";

    const [vigente] = await tx.select().from(criteriosLinea).where(eq(criteriosLinea.linea, propuesta.linea)).for("update");
    if ((vigente?.revision ?? 0) !== propuesta.revisionBase) return "desactualizada";

    const datos = { contenido, fuentes: propuesta.fuentes, actualizadoPor: revisadoPor };
    if (vigente) {
      await tx
        .update(criteriosLinea)
        .set({ ...datos, revision: vigente.revision + 1 })
        .where(and(eq(criteriosLinea.linea, propuesta.linea), eq(criteriosLinea.revision, vigente.revision)));
    } else {
      await tx.insert(criteriosLinea).values({ linea: propuesta.linea, ...datos });
    }
    await tx.update(propuestasCriterios).set({ estado: "aprobada", contenido, revisadoPor }).where(eq(propuestasCriterios.id, id));
    return "aprobada";
  });
}
