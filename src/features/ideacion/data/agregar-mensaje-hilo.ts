import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, ideaciones, mensajesHilo, type CalculoIdea, type MensajeIdea, type PerfilIdea, type ValidacionIdea } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS } from "@/features/conversaciones/conversacion";
import { datosDeMensaje } from "@/features/ideacion/mensajes-hilo";
import { sinIdeaPropuesta } from "@/features/ideacion/domain/estados";

/**
 * - `agregado`: el mensaje quedó en el hilo.
 * - `descartado`: el hilo ya no lo espera. Un mensaje del equipo, porque Hugo
 *   está contestando el anterior o la idea no admite mensajes. Una respuesta
 *   de Hugo, porque el equipo escribió otra cosa o ya estaba contestado.
 * - `ficha-cambio`: Hugo cambió la ficha pero la idea ya no está en revisión o
 *   su ficha cambió mientras contestaba. No se guardó nada.
 */
export type ResultadoMensajeHilo = "agregado" | "descartado" | "ficha-cambio";

/**
 * Suma un mensaje a un hilo. El hilo queda bloqueado mientras tanto, así cada
 * mensaje del equipo tiene su respuesta aunque dos personas escriban a la vez.
 *
 * Uno del equipo solo entra si Hugo no está contestando otro en ese hilo y,
 * con `ideacionId`, si la idea ya está propuesta (en revisión o aprobada). Sin
 * ella es una pregunta de antes de idear: entra si no hay una idea propuesta
 * ni una ideación en curso. Una respuesta de Hugo con `respondeA` solo entra
 * si ese sigue siendo el último mensaje del hilo.
 *
 * Si Hugo cambió la ficha, `perfil` la guarda en la misma transacción, solo si
 * la idea sigue en revisión y su ficha es todavía `perfilBase`, la que Hugo
 * leyó: otro hilo o un deshacer pudo cambiarla mientras tanto. `validacion`
 * (el dictamen y la ficha que revisó, si Hugo la validó) solo va con `perfil`.
 * `investigacion` trae el informe con lo que Hugo encontró y `calculos`, las
 * cuentas de la idea con las de este turno: se guardan esté en revisión o aprobada.
 */
export async function agregarMensajeHilo({
  hiloId,
  ideacionId,
  mensaje,
  perfil,
  validacion,
  investigacion,
  calculos,
}: {
  hiloId: string;
  /** La versión de la idea sobre la que se escribe. Null antes de que haya una idea. */
  ideacionId: string | null;
  mensaje: MensajeIdea;
  /** La ficha antes y después de los cambios que hizo Hugo en este mensaje. */
  perfil?: { base: PerfilIdea; nuevo: PerfilIdea };
  validacion?: { dictamen: ValidacionIdea; perfil: PerfilIdea };
  investigacion?: string;
  calculos?: CalculoIdea[];
}): Promise<ResultadoMensajeHilo> {
  return db.transaction(async (tx) => {
    const [hilo] = await tx.select({ id: hilos.id }).from(hilos).where(eq(hilos.id, hiloId)).for("update");
    if (!hilo) return "descartado";

    const [ultimo] = await tx
      .select({ id: mensajesHilo.id, de: mensajesHilo.de, en: mensajesHilo.createdAt })
      .from(mensajesHilo)
      .where(eq(mensajesHilo.hiloId, hiloId))
      .orderBy(desc(mensajesHilo.createdAt), desc(mensajesHilo.id))
      .limit(1);

    if (mensaje.de === "equipo") {
      const contestando = ultimo?.de === "equipo" && ultimo.en.getTime() > Date.now() - ESPERA_RESPUESTA_HUGO_MS;
      if (contestando) return "descartado";
      if (ideacionId) {
        const [propuesta] = await tx
          .select({ id: ideaciones.id })
          .from(ideaciones)
          .where(and(eq(ideaciones.id, ideacionId), inArray(ideaciones.estado, ["esperando_revision", "aprobada"])));
        if (!propuesta) return "descartado";
      } else {
        const [proyecto] = await tx.select({ id: hilos.proyectoId }).from(hilos).where(eq(hilos.id, hiloId));
        const [ultima] = await tx
          .select({ estado: ideaciones.estado, perfil: ideaciones.perfil, updatedAt: ideaciones.updatedAt })
          .from(ideaciones)
          .where(eq(ideaciones.proyectoId, proyecto.id))
          .orderBy(desc(ideaciones.createdAt))
          .limit(1);
        if (!sinIdeaPropuesta(ultima)) return "descartado";
      }
    } else if (mensaje.respondeA && ultimo?.id !== mensaje.respondeA) {
      return "descartado";
    }

    if (perfil && ideacionId) {
      const cambiada = await tx
        .update(ideaciones)
        .set({ perfil: perfil.nuevo, ...(validacion ? { validacion: validacion.dictamen, perfilValidado: validacion.perfil } : {}) })
        .where(
          and(
            eq(ideaciones.id, ideacionId),
            eq(ideaciones.estado, "esperando_revision"),
            sql`${ideaciones.perfil} = ${JSON.stringify(perfil.base)}::jsonb`,
          ),
        )
        .returning({ id: ideaciones.id });
      if (cambiada.length === 0) return "ficha-cambio";
    }
    if ((investigacion || calculos) && ideacionId) {
      await tx
        .update(ideaciones)
        .set({ ...(investigacion ? { investigacion } : {}), ...(calculos ? { calculos } : {}) })
        .where(eq(ideaciones.id, ideacionId));
    }

    const en = new Date(mensaje.en);
    await tx.insert(mensajesHilo).values({
      id: mensaje.id,
      hiloId,
      ideacionId,
      de: mensaje.de,
      respondeA: mensaje.respondeA ?? null,
      texto: mensaje.texto,
      autor: mensaje.autor,
      datos: datosDeMensaje(mensaje),
      createdAt: en,
    });
    await tx.update(hilos).set({ updatedAt: en }).where(eq(hilos.id, hiloId));
    return "agregado";
  });
}
