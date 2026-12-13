import "server-only";
import { db } from "@/db";
import { hilos, type FaseHilo } from "@/db/schema";

/**
 * Abre un hilo con el id que generó el navegador. Si ya existe (un reintento
 * del mismo envío), no hace nada: quien llama comprueba con `obtenerHilo` que
 * sea del proyecto.
 */
export async function crearHilo(valores: { id: string; proyectoId: string; fase: FaseHilo; titulo: string; creadoPor: string }) {
  await db.insert(hilos).values(valores).onConflictDoNothing({ target: hilos.id });
}
