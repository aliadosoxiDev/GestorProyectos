import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { mensajesFase, mensajesHilo } from "@/db/schema";

/** El hilo de un mensaje, esté en la tabla de Ideación o en la de las otras etapas. */
export async function obtenerHiloDeMensaje(mensajeId: string): Promise<string | null> {
  const buscar = (tabla: typeof mensajesFase | typeof mensajesHilo) => db.select({ hiloId: tabla.hiloId }).from(tabla).where(eq(tabla.id, mensajeId));
  const [fila] = (await Promise.all([buscar(mensajesHilo), buscar(mensajesFase)])).flat();
  return fila?.hiloId ?? null;
}
