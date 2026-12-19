import "server-only";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, type AccionMensajeFase } from "@/db/schema";
import type { FaseAgente } from "../domain/fases";
import { esperaConfirmacion } from "../domain/propuestas";
import { filaAMensajeFase } from "../mensajes";

/**
 * Deja en la propuesta de Hugo quién la confirmó, para lanzarla después. El
 * hilo queda bloqueado mientras tanto, así nadie escribe en él a la vez. Solo
 * se confirma la propuesta de la última respuesta del hilo: si el equipo ya
 * escribió otra cosa (para ajustarla, por ejemplo), quedó sin confirmar.
 *
 * - `confirmada`: con la acción como quedó, lista para lanzar.
 * - `vencida`: el hilo siguió después de la propuesta.
 * - `no-aplica`: el mensaje no es de este proyecto y fase, no trae propuesta o ya la confirmaron.
 */
export async function confirmarPropuestaFase({
  proyectoId,
  fase,
  mensajeId,
  usuarioId,
}: {
  proyectoId: string;
  fase: FaseAgente;
  mensajeId: string;
  usuarioId: string;
}): Promise<{ resultado: "confirmada"; accion: AccionMensajeFase } | { resultado: "vencida" | "no-aplica" }> {
  return db.transaction(async (tx) => {
    const [fila] = await tx
      .select({ mensaje: mensajesFase, proyectoId: hilos.proyectoId, fase: hilos.fase })
      .from(mensajesFase)
      .innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId))
      .where(eq(mensajesFase.id, mensajeId))
      .for("update", { of: hilos });
    if (fila?.proyectoId !== proyectoId || fila.fase !== fase) return { resultado: "no-aplica" };
    const mensaje = filaAMensajeFase(fila.mensaje);
    if (mensaje.de !== "hugo" || !mensaje.accion || !esperaConfirmacion(mensaje.accion)) return { resultado: "no-aplica" };

    const [ultimo] = await tx
      .select({ id: mensajesFase.id })
      .from(mensajesFase)
      .where(eq(mensajesFase.hiloId, mensaje.hiloId))
      .orderBy(desc(mensajesFase.createdAt), desc(mensajesFase.id))
      .limit(1);
    if (ultimo?.id !== mensajeId) return { resultado: "vencida" };

    const accion: AccionMensajeFase = { ...mensaje.accion, confirmacion: { por: usuarioId, en: new Date().toISOString() } };
    await tx
      .update(mensajesFase)
      .set({ datos: { ...fila.mensaje.datos, accion } })
      .where(eq(mensajesFase.id, mensajeId));
    return { resultado: "confirmada", accion };
  });
}
