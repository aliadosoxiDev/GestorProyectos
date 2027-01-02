import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { db } from "@/db";
import { adjuntosChat } from "@/db/schema";

type Transaccion = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Une los archivos al mensaje que los envía, en la misma transacción. Solo los
 * de ese proyecto, de quien escribe y que no salieron ya con otro mensaje. Si
 * falta alguno lanza un error: el mensaje no se guarda sin su archivo.
 */
export async function enviarAdjuntos(
  tx: Transaccion,
  { ids, proyectoId, hiloId, mensajeId, autor }: { ids: readonly string[]; proyectoId: string; hiloId: string; mensajeId: string; autor: string },
) {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return;
  const enviados = await tx
    .update(adjuntosChat)
    .set({ hiloId, mensajeId })
    .where(and(inArray(adjuntosChat.id, unicos), eq(adjuntosChat.proyectoId, proyectoId), eq(adjuntosChat.subidoPor, autor), isNull(adjuntosChat.mensajeId)))
    .returning({ id: adjuntosChat.id });
  if (enviados.length !== unicos.length) throw new Error("Uno de los archivos ya no está disponible. Quítalo y adjúntalo de nuevo.");
}
