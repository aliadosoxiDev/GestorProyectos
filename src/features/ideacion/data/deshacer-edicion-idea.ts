import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { ideaciones } from "@/db/schema";
import { hugoContestando } from "../conversacion";
import { revertirEdicion } from "../edicion";

/**
 * Devuelve a su texto anterior los campos que Hugo cambió con un mensaje del
 * hilo y deja en el mensaje quién lo deshizo. Solo en una idea en revisión y
 * mientras Hugo no esté contestando: su respuesta reescribe el perfil entero y
 * se llevaría lo deshecho. La fila queda bloqueada para que no se cruce con
 * otro mensaje. Un campo que se volvió a cambiar después no se toca.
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
      .select({ estado: ideaciones.estado, perfil: ideaciones.perfil, conversacion: ideaciones.conversacion })
      .from(ideaciones)
      .where(eq(ideaciones.id, ideacionId))
      .for("update");
    if (!fila?.perfil || fila.estado !== "esperando_revision" || hugoContestando(fila.conversacion)) return "no-aplica";

    const mensaje = fila.conversacion.find((m) => m.id === mensajeId);
    if (mensaje?.de !== "hugo" || !mensaje.edicion?.length || mensaje.deshecha) return "no-aplica";

    const { perfil, revertidos } = revertirEdicion(fila.perfil, mensaje.edicion);
    if (revertidos.length === 0) return "reemplazada";

    const deshecha = { en: new Date().toISOString(), por: usuarioId };
    await tx
      .update(ideaciones)
      .set({ perfil, conversacion: fila.conversacion.map((m) => (m.id === mensajeId ? { ...m, deshecha } : m)) })
      .where(eq(ideaciones.id, ideacionId));
    return "deshecha";
  });
}
