import "server-only";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, ideaciones, mensajesHilo } from "@/db/schema";
import { revertirEdicion } from "../domain/edicion";
import { filaAMensaje, mensajesPendientes } from "@/features/ideacion/mensajes-hilo";

/**
 * Devuelve a su texto anterior los campos que Hugo cambió con un mensaje del
 * hilo y deja en el mensaje quién lo deshizo. Solo en una idea en revisión y
 * mientras Hugo no esté contestando en ningún hilo del proyecto: su respuesta
 * guardaría la ficha que leyó antes. La fila de la idea queda bloqueada para
 * que no se cruce con otro deshacer. Un campo que se volvió a cambiar después
 * no se toca.
 *
 * - `deshecha`: volvió al texto anterior al menos un campo.
 * - `reemplazada`: todos esos campos ya cambiaron después.
 * - `no-aplica`: la idea ya no está en revisión, Hugo está contestando o el
 *   mensaje no tiene una edición sin deshacer.
 */
export async function deshacerEdicionIdea({
  ideacionId,
  mensajeId,
  usuarioId,
}: {
  ideacionId: string;
  mensajeId: string;
  usuarioId: string;
}): Promise<"deshecha" | "reemplazada" | "no-aplica"> {
  return db.transaction(async (tx) => {
    const [fila] = await tx
      .select({ estado: ideaciones.estado, perfil: ideaciones.perfil, proyectoId: ideaciones.proyectoId })
      .from(ideaciones)
      .where(eq(ideaciones.id, ideacionId))
      .for("update");
    if (!fila?.perfil || fila.estado !== "esperando_revision") return "no-aplica";

    const delProyecto = await tx
      .select({ mensaje: mensajesHilo })
      .from(mensajesHilo)
      .innerJoin(hilos, eq(hilos.id, mensajesHilo.hiloId))
      .where(and(eq(hilos.proyectoId, fila.proyectoId), eq(hilos.fase, "ideacion")))
      .orderBy(asc(mensajesHilo.createdAt), asc(mensajesHilo.id));
    const mensajes = delProyecto.map((f) => filaAMensaje(f.mensaje));
    if (mensajesPendientes(mensajes).length > 0) return "no-aplica";

    const mensaje = mensajes.find((m) => m.id === mensajeId);
    if (mensaje?.ideacionId !== ideacionId || mensaje.de !== "hugo" || !mensaje.edicion?.length || mensaje.deshecha) return "no-aplica";

    const { perfil, revertidos } = revertirEdicion(fila.perfil, mensaje.edicion);
    if (revertidos.length === 0) return "reemplazada";

    const deshecha = { en: new Date().toISOString(), por: usuarioId };
    const original = delProyecto.find((f) => f.mensaje.id === mensajeId)!.mensaje;
    await tx.update(ideaciones).set({ perfil }).where(eq(ideaciones.id, ideacionId));
    await tx
      .update(mensajesHilo)
      .set({ datos: { ...original.datos, deshecha } })
      .where(eq(mensajesHilo.id, mensajeId));
    return "deshecha";
  });
}
