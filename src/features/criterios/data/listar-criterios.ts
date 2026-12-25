import "server-only";
import { desc, inArray } from "drizzle-orm";
import { db } from "@/db";
import { criteriosLinea, propuestasCriterios } from "@/db/schema";

/** Los criterios de todas las líneas y las propuestas que esperan a Hugo o al equipo. */
export async function listarCriterios() {
  const [criterios, abiertas] = await Promise.all([
    db
      .select({
        linea: criteriosLinea.linea,
        revision: criteriosLinea.revision,
        fuentes: criteriosLinea.fuentes,
        updatedAt: criteriosLinea.updatedAt,
      })
      .from(criteriosLinea),
    db
      .select({ linea: propuestasCriterios.linea, estado: propuestasCriterios.estado, createdAt: propuestasCriterios.createdAt })
      .from(propuestasCriterios)
      .where(inArray(propuestasCriterios.estado, ["en_curso", "pendiente"]))
      .orderBy(desc(propuestasCriterios.createdAt)),
  ]);
  return { criterios, abiertas };
}
