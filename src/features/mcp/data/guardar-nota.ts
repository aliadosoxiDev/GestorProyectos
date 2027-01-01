import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, type FaseHilo } from "@/db/schema";
import { idDeContenido } from "./id-de-contenido";

export type NotaNueva = {
  proyectoId: string;
  usuarioId: string;
  fase: FaseHilo;
  /** La versión de la idea sobre la que se escribió, en Ideación. */
  ideacionId: string | null;
  chat: string;
  equipo: string;
  hugo: string;
  /** Clave estable opcional para derivar el UUID del hilo (p. ej. el UUID de un archivo generado). */
  claveId?: string;
  /** Si el hilo ya existe, actualiza el mensaje de Hugo con el nuevo contenido (p. ej. al completar un formato que faltaba). */
  actualizarSiExiste?: boolean;
};

/**
 * Abre un chat del proyecto con la nota ya contestada, así nadie queda
 * esperando a Hugo. Si Claude repite la llamada, no la guarda dos veces.
 */
export async function guardarNota(nota: NotaNueva): Promise<"guardada" | "ya_estaba" | "actualizada"> {
  const { proyectoId, usuarioId, fase, ideacionId, chat, actualizarSiExiste = false } = nota;
  const hiloId = idDeContenido(nota.claveId ? ["clave", proyectoId, nota.claveId] : [proyectoId, usuarioId, nota.equipo, nota.hugo]);
  return db.transaction(async (tx) => {
    const nuevos = await tx
      .insert(hilos)
      .values({ id: hiloId, proyectoId, fase, titulo: chat, creadoPor: usuarioId })
      .onConflictDoNothing({ target: hilos.id })
      .returning({ id: hilos.id });
    if (nuevos.length === 0) {
      if (!actualizarSiExiste) return "ya_estaba";
      await tx.update(mensajesFase).set({ texto: nota.hugo }).where(and(eq(mensajesFase.hiloId, hiloId), eq(mensajesFase.de, "hugo")));
      await tx.update(hilos).set({ updatedAt: new Date() }).where(eq(hilos.id, hiloId));
      return "actualizada";
    }

    const pregunta = randomUUID();
    const ahora = Date.now();
    const comun = { hiloId, ideacionId, datos: { etapa: fase } };
    await tx.insert(mensajesFase).values([
      { ...comun, id: pregunta, de: "equipo", texto: nota.equipo, autor: usuarioId, respondeA: null, createdAt: new Date(ahora) },
      { ...comun, id: randomUUID(), de: "hugo", texto: nota.hugo, autor: null, respondeA: pregunta, createdAt: new Date(ahora + 1) },
    ]);
    return "guardada";
  });
}
