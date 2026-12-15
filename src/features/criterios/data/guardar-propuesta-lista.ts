import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { propuestasCriterios } from "@/db/schema";

/**
 * Deja la propuesta lista para revisión. La pendiente de la que partió queda
 * reemplazada: sus cambios ya van incluidos en esta.
 */
export async function guardarPropuestaLista({
  id,
  contenido,
  resumen,
  fuentes,
  revisionBase,
  reemplaza,
}: {
  id: string;
  contenido: string;
  resumen: string;
  fuentes: string[];
  revisionBase: number;
  reemplaza: string | null;
}) {
  return db.transaction(async (tx) => {
    const [lista] = await tx
      .update(propuestasCriterios)
      .set({ estado: "pendiente", contenido, resumen, fuentes, revisionBase, error: null })
      .where(and(eq(propuestasCriterios.id, id), eq(propuestasCriterios.estado, "en_curso")))
      .returning({ id: propuestasCriterios.id });
    if (lista && reemplaza) {
      await tx
        .update(propuestasCriterios)
        .set({ estado: "reemplazada" })
        .where(and(eq(propuestasCriterios.id, reemplaza), inArray(propuestasCriterios.estado, ["pendiente"])));
    }
    return Boolean(lista);
  });
}
