import "server-only";
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { mensajesFase, mensajesHilo } from "@/db/schema";

/**
 * El último mensaje de un hilo, o undefined si no tiene. Un hilo que empezó en
 * Ideación y siguió en otra etapa tiene mensajes en las dos tablas. Recibe la
 * transacción de quien va a escribir, con el hilo ya bloqueado.
 */
export async function ultimoMensajeDeHilo(tx: Pick<Db, "select">, hiloId: string) {
  const ultimoDe = (tabla: typeof mensajesFase | typeof mensajesHilo) =>
    tx
      .select({ id: tabla.id, de: tabla.de, en: tabla.createdAt })
      .from(tabla)
      .where(eq(tabla.hiloId, hiloId))
      .orderBy(desc(tabla.createdAt), desc(tabla.id))
      .limit(1);
  const [deIdea] = await ultimoDe(mensajesHilo);
  const [deFase] = await ultimoDe(mensajesFase);
  if (!deIdea || !deFase) return deIdea ?? deFase;
  return deFase.en >= deIdea.en ? deFase : deIdea;
}
