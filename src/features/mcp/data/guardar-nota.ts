import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { db } from "@/db";
import { hilos, mensajesFase, type FaseHilo } from "@/db/schema";

export type NotaNueva = {
  proyectoId: string;
  usuarioId: string;
  fase: FaseHilo;
  /** La versión de la idea sobre la que se escribió, en Ideación. */
  ideacionId: string | null;
  chat: string;
  equipo: string;
  hugo: string;
};

/** Un UUID que sale del contenido: la misma nota siempre abre el mismo chat. */
function idDeNota({ proyectoId, usuarioId, equipo, hugo }: NotaNueva): string {
  const h = createHash("sha256").update(JSON.stringify([proyectoId, usuarioId, equipo, hugo])).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/**
 * Abre un chat del proyecto con la nota ya contestada, así nadie queda
 * esperando a Hugo. Si Claude repite la llamada, no la guarda dos veces.
 */
export async function guardarNota(nota: NotaNueva): Promise<"guardada" | "ya_estaba"> {
  const { proyectoId, usuarioId, fase, ideacionId, chat } = nota;
  const hiloId = idDeNota(nota);
  return db.transaction(async (tx) => {
    const nuevos = await tx
      .insert(hilos)
      .values({ id: hiloId, proyectoId, fase, titulo: chat, creadoPor: usuarioId })
      .onConflictDoNothing({ target: hilos.id })
      .returning({ id: hilos.id });
    if (nuevos.length === 0) return "ya_estaba";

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
