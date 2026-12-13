import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, ideaciones, mensajesHilo, type MensajeIdea, type PerfilIdea, type ValidacionIdea } from "@/db/schema";
import { ESPERA_RESPUESTA_HUGO_MS } from "@/features/conversaciones/conversacion";
import { datosDeMensaje } from "@/features/conversaciones/mensajes-hilo";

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
 * Uno del equipo solo entra si la idea ya está propuesta (en revisión o
 * aprobada) y Hugo no está contestando otro en ese hilo. Una respuesta de Hugo
 * con `respondeA` solo entra si ese sigue siendo el último mensaje del hilo.
 *
 * Si Hugo cambió la ficha, `perfil` la guarda en la misma transacción, solo si
 * la idea sigue en revisión y su ficha es todavía `perfilBase`, la que Hugo
 * leyó: otro hilo o un deshacer pudo cambiarla mientras tanto. `validacion`
 * (el dictamen, si Hugo la validó) solo va con `perfil`. `investigacion` trae
 * el informe con lo que Hugo encontró y se guarda esté en revisión o aprobada.
 */
export async function agregarMensajeHilo({
  hiloId,
  ideacionId,
  mensaje,
  perfil,
  validacion,
  investigacion,
}: {
  hiloId: string;
  /** La versión de la idea sobre la que se escribe. */
  ideacionId: string;
  mensaje: MensajeIdea;
  /** La ficha antes y después de los cambios que hizo Hugo en este mensaje. */
  perfil?: { base: PerfilIdea; nuevo: PerfilIdea };
  validacion?: ValidacionIdea;
  investigacion?: string;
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
      const [propuesta] = await tx
        .select({ id: ideaciones.id })
        .from(ideaciones)
        .where(and(eq(ideaciones.id, ideacionId), inArray(ideaciones.estado, ["esperando_revision", "aprobada"])));
      if (!propuesta) return "descartado";
    } else if (mensaje.respondeA && ultimo?.id !== mensaje.respondeA) {
      return "descartado";
    }

    if (perfil) {
      const cambiada = await tx
        .update(ideaciones)
        .set({ perfil: perfil.nuevo, ...(validacion ? { validacion } : {}) })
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
    if (investigacion) await tx.update(ideaciones).set({ investigacion }).where(eq(ideaciones.id, ideacionId));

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
