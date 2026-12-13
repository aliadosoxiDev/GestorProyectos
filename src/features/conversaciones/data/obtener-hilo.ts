import "server-only";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos } from "@/db/schema";

/** Un hilo por su id, o undefined si no existe. */
export async function obtenerHilo(hiloId: string) {
  return db.query.hilos.findFirst({ where: eq(hilos.id, hiloId) });
}
