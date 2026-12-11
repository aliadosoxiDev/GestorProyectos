import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, type MensajeIdea, type PerfilIdea, type ValidacionIdea } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS } from "../conversacion";

/**
 * Suma un mensaje al hilo de la idea. Uno del equipo solo entra si la idea ya
 * está propuesta (en revisión o aprobada) y Hugo no está contestando otro: así
 * cada mensaje tiene su respuesta. Uno de Hugo con `respondeA` solo entra si
 * ese sigue siendo el último mensaje del hilo: si el equipo escribió otro
 * mientras Hugo tardaba, la respuesta llegaría fuera de orden, y si Hugo ya lo
 * contestó (un reintento), sería una respuesta doble. En los dos casos se descarta.
 * Si Hugo cambió el perfil, `perfil` lo guarda en la misma escritura, y solo
 * si la idea sigue en revisión: una aprobada no se toca. Lo mismo `validacion`,
 * el dictamen si Hugo pasó la ficha por el validador, que solo va con `perfil`.
 * Si Hugo encontró datos en internet, `investigacion` trae el informe con
 * ellos y se guarda en la misma escritura, esté la idea en revisión o aprobada.
 * Devuelve si se agregó.
 */
export async function agregarMensajeIdea({
  ideacionId,
  mensaje,
  respondeA,
  perfil,
  validacion,
  investigacion,
}: {
  ideacionId: string;
  mensaje: MensajeIdea;
  /** Id del mensaje del equipo que contesta Hugo. */
  respondeA?: string;
  /** El perfil con los cambios que hizo Hugo en este mensaje. */
  perfil?: PerfilIdea;
  /** El dictamen del validador sobre ese perfil. */
  validacion?: ValidacionIdea;
  /** El informe de la investigación con lo que Hugo encontró en este mensaje. */
  investigacion?: string;
}) {
  const nuevo = sql`${ideaciones.conversacion} || ${JSON.stringify([mensaje])}::jsonb`;
  if (mensaje.de === "hugo") {
    const filas = await db
      .update(ideaciones)
      .set({
        conversacion: nuevo,
        ...(perfil ? { perfil, ...(validacion ? { validacion } : {}) } : {}),
        ...(investigacion ? { investigacion } : {}),
      })
      .where(
        and(
          eq(ideaciones.id, ideacionId),
          perfil ? eq(ideaciones.estado, "esperando_revision") : undefined,
          respondeA ? sql`${ideaciones.conversacion} -> -1 ->> 'id' = ${respondeA}` : undefined,
        ),
      )
      .returning({ id: ideaciones.id });
    return filas.length > 0;
  }

  const limite = new Date(Date.now() - ESPERA_RESPUESTA_HUGO_MS).toISOString();
  const filas = await db
    .update(ideaciones)
    .set({ conversacion: nuevo })
    .where(
      and(
        eq(ideaciones.id, ideacionId),
        inArray(ideaciones.estado, ["esperando_revision", "aprobada"]),
        sql`(
          jsonb_array_length(${ideaciones.conversacion}) = 0
          or ${ideaciones.conversacion} -> -1 ->> 'de' = 'hugo'
          or (${ideaciones.conversacion} -> -1 ->> 'en')::timestamptz < ${limite}::timestamptz
        )`,
      ),
    )
    .returning({ id: ideaciones.id });
  return filas.length > 0;
}
