import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajeParaChat } from "@/db/mensaje-para-chat";
import { hilos, mensajesFase, type EdicionFase } from "@/db/schema";
import { filaAMensajeFase, pendientesFase } from "../mensajes";
import { cambiarEnSitio } from "./cambiar-en-sitio";

/**
 * Devuelve a como estaba lo que Hugo cambió en su sitio (capítulos,
 * requisitos, cifras, el modelo o la ficha de la idea) con un mensaje y deja en el mensaje quién lo deshizo. Solo mientras Hugo no esté
 * contestando en ningún hilo del proyecto: desde cualquiera cambia lo mismo y su respuesta podría traer cambios
 * sobre lo que leyó antes. Lo que se volvió a cambiar después no se toca.
 *
 * - `deshecha`: volvió al menos un capítulo o requisito. Trae los que volvieron.
 * - `reemplazada`: todos ya cambiaron después, o el documento o la evaluación ya no están en revisión.
 * - `no-aplica`: Hugo está contestando o el mensaje no tiene cambios sin deshacer.
 */
export async function deshacerEdicionFase({
  proyectoId,
  mensajeId,
  usuarioId,
}: {
  proyectoId: string;
  mensajeId: string;
  usuarioId: string;
}): Promise<{ resultado: "deshecha"; revertidas: EdicionFase[] } | { resultado: "reemplazada" | "no-aplica" }> {
  return db.transaction(async (tx) => {
    const [fila] = await tx
      .select({ mensaje: mensajesFase, proyectoId: hilos.proyectoId })
      .from(mensajesFase)
      .innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId))
      .where(eq(mensajesFase.id, mensajeId))
      .for("update", { of: mensajesFase });
    if (fila?.proyectoId !== proyectoId) return { resultado: "no-aplica" };
    const mensaje = fila.mensaje.datos;
    if (fila.mensaje.de !== "hugo" || !mensaje.edicion?.length || mensaje.deshecha) return { resultado: "no-aplica" };

    const delProyecto = await tx
      .select({ mensaje: mensajeParaChat })
      .from(mensajesFase)
      .innerJoin(hilos, eq(hilos.id, mensajesFase.hiloId))
      .where(eq(hilos.proyectoId, fila.proyectoId))
      .orderBy(asc(mensajesFase.createdAt), asc(mensajesFase.id));
    if (pendientesFase(delProyecto.map((f) => filaAMensajeFase(f.mensaje))).length > 0) return { resultado: "no-aplica" };

    const revertidas: EdicionFase[] = [];
    for (const edicion of mensaje.edicion) {
      const revertida = await cambiarEnSitio(tx, edicion, "antes");
      if (revertida) revertidas.push(revertida);
    }
    if (revertidas.length === 0) return { resultado: "reemplazada" };

    const deshecha = { en: new Date().toISOString(), por: usuarioId };
    await tx
      .update(mensajesFase)
      .set({ datos: { ...fila.mensaje.datos, deshecha } })
      .where(eq(mensajesFase.id, mensajeId));
    return { resultado: "deshecha", revertidas };
  });
}
