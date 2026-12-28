import "server-only";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { ideaciones, type CalculoIdea, type PerfilIdea, type ValidacionIdea } from "@/db/schema";
import { ideaEditable } from "@/features/ideacion/data/idea-editable";
import { soloCambiaNombre } from "@/features/ideacion/domain/edicion";

type Transaccion = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Lo que un turno de Hugo deja en la idea, además de su mensaje. */
export type IdeaDelTurno = {
  ideacionId: string;
  /** La ficha antes y después de los cambios que hizo Hugo en este turno. */
  perfil?: { base: PerfilIdea; nuevo: PerfilIdea };
  /** El dictamen y la ficha que revisó, si Hugo la validó. Solo se guarda con `perfil`. */
  validacion?: { dictamen: ValidacionIdea; perfil: PerfilIdea };
  /** El informe de la investigación con lo que Hugo encontró. */
  investigacion?: string;
  /** Las cuentas de la idea con las de este turno. */
  calculos?: CalculoIdea[];
};

/**
 * Guarda en la idea lo que hizo Hugo en un turno, en la transacción que guarda
 * su respuesta. La ficha solo cambia si la idea sigue en revisión (o ya se aprobó y
 * solo cambia el nombre, ver `ideaEditable`) y está como Hugo la leyó: otro
 * hilo o un deshacer pudo cambiarla mientras contestaba. El
 * informe y las cuentas se guardan aunque la ficha no se pueda cambiar o la
 * idea ya esté aprobada. Devuelve si la ficha quedó guardada.
 */
export async function guardarIdeaDelTurno(tx: Transaccion, { ideacionId, perfil, validacion, investigacion, calculos }: IdeaDelTurno): Promise<boolean> {
  if (investigacion || calculos) {
    await tx
      .update(ideaciones)
      .set({ ...(investigacion ? { investigacion } : {}), ...(calculos ? { calculos } : {}) })
      .where(eq(ideaciones.id, ideacionId));
  }
  if (!perfil) return false;
  const cambiada = await tx
    .update(ideaciones)
    .set({ perfil: perfil.nuevo, ...(validacion ? { validacion: validacion.dictamen, perfilValidado: validacion.perfil } : {}) })
    .where(
      and(
        eq(ideaciones.id, ideacionId),
        ideaEditable(soloCambiaNombre(perfil.base, perfil.nuevo)),
        sql`${ideaciones.perfil} = ${JSON.stringify(perfil.base)}::jsonb`,
      ),
    )
    .returning({ id: ideaciones.id });
  return cambiada.length > 0;
}
