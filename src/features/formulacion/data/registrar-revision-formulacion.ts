import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones, proyectos } from "@/db/schema";

/**
 * Registra la decisión de una persona sobre el documento técnico. Solo cambia
 * una formulación que espera revisión: si dos personas deciden a la vez,
 * cuenta la primera. Aprobarla deja el proyecto listo para radicar si sigue en
 * formulación. No se aprueba mientras el PDF no refleje el documento (Hugo lo
 * cambió desde el hilo y el PDF se está volviendo a armar o no se pudo): se
 * aprobaría un PDF distinto del documento. Pedir ajustes sí se puede.
 * La edición que vio la persona debe seguir vigente incluso si otra ya se recompiló.
 */
export async function registrarRevisionFormulacion({
  formulacionId,
  comentario,
  revisorId,
  ...decision
}: {
  formulacionId: string;
  comentario: string | null;
  revisorId: string;
} & ({ aprobada: true; edicionRevisada: number } | { aprobada: false })) {
  const { aprobada } = decision;
  const ahora = new Date();
  return db.transaction(async (tx) => {
    const [fila] = await tx
      .update(formulaciones)
      .set({
        estado: aprobada ? "aprobada" : "rechazada",
        revisadaPor: revisorId,
        revisadaEn: ahora,
        comentarioRevision: comentario,
        finalizadaEn: ahora,
      })
      .where(
        and(
          eq(formulaciones.id, formulacionId),
          eq(formulaciones.estado, "esperando_revision"),
          aprobada ? eq(formulaciones.edicionesDocumento, decision.edicionRevisada) : undefined,
          aprobada ? sql`coalesce(${formulaciones.validacion}->>'edicion', '0') = ${formulaciones.edicionesDocumento}::text
            and ${formulaciones.validacion} is not null` : undefined,
          aprobada ? eq(formulaciones.pdfDeEdicion, formulaciones.edicionesDocumento) : undefined,
        ),
      )
      .returning({ proyectoId: formulaciones.proyectoId });
    if (!fila) return false;

    if (aprobada) {
      await tx
        .update(proyectos)
        .set({ estado: "listo" })
        .where(and(eq(proyectos.id, fila.proyectoId), eq(proyectos.estado, "en_formulacion")));
    }
    return true;
  });
}
