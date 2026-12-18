import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { formulaciones } from "@/db/schema";

/**
 * Registra la decisión de una persona sobre el documento técnico. Solo cambia
 * una formulación que espera revisión: si dos personas deciden a la vez,
 * cuenta la primera. Aprobarla no mueve el proyecto: declararlo listo para
 * radicar es otro paso, con sus controles (`features/radicacion`). Solo se
 * aprueba con el dictamen favorable de la edición vigente y con el PDF de esa
 * edición (si Hugo lo cambió desde el hilo y el PDF se está volviendo a armar
 * o no se pudo, se aprobaría un PDF distinto del documento). Pedir ajustes
 * sí se puede siempre. La edición que vio la persona debe seguir vigente
 * incluso si otra ya se recompiló.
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
  const filas = await db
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
          and ${formulaciones.validacion}->>'pasa' = 'true'` : undefined,
        aprobada ? eq(formulaciones.pdfDeEdicion, formulaciones.edicionesDocumento) : undefined,
      ),
    )
    .returning({ id: formulaciones.id });
  return filas.length > 0;
}
