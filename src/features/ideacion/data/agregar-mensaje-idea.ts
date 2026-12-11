import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones, type MensajeIdea, type PerfilIdea } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS } from "../conversacion";

/**
 * Suma un mensaje al hilo de la idea. Uno del equipo solo entra si la idea ya
 * está propuesta (en revisión o aprobada) y Hugo no está contestando otro: así
 * cada mensaje tiene su respuesta. Uno de Hugo con `respondeA` solo entra si
 * ese sigue siendo el último mensaje del equipo: si el equipo escribió otro
 * mientras Hugo tardaba, la respuesta llegaría fuera de orden y se descarta.
 * Si Hugo reescribió campos del perfil, `perfil` lo guarda en la misma
 * escritura, y solo si la idea sigue en revisión: una aprobada no se toca.
 * Devuelve si se agregó.
 */
export async function agregarMensajeIdea({
  ideacionId,
  mensaje,
  respondeA,
  perfil,
}: {
  ideacionId: string;
  mensaje: MensajeIdea;
  /** Id del mensaje del equipo que contesta Hugo. */
  respondeA?: string;
  /** El perfil con los cambios que hizo Hugo en este mensaje. */
  perfil?: PerfilIdea;
}) {
  const nuevo = sql`${ideaciones.conversacion} || ${JSON.stringify([mensaje])}::jsonb`;
  if (mensaje.de === "hugo") {
    const filas = await db
      .update(ideaciones)
      .set(perfil ? { conversacion: nuevo, perfil } : { conversacion: nuevo })
      .where(
        and(
          eq(ideaciones.id, ideacionId),
          perfil ? eq(ideaciones.estado, "esperando_revision") : undefined,
          respondeA
            ? sql`(
                select m ->> 'id'
                from jsonb_array_elements(${ideaciones.conversacion}) with ordinality as e(m, n)
                where m ->> 'de' = 'equipo'
                order by n desc
                limit 1
              ) = ${respondeA}`
            : undefined,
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
