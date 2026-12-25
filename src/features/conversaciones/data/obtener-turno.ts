import "server-only";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, mensajesHilo, type AccionMensajeFase, type FaseHilo } from "@/db/schema";
import { tituloVisible } from "@/features/conversaciones/hilos";
import { formatoFechaHoraCorta } from "@/lib/formato";
import { etapaDeMensajeFase } from "./etapa-mensaje";

/**
 * Una pregunta del equipo y la respuesta de Hugo. Se busca en las dos tablas:
 * un hilo que empezó en Ideación sigue en las otras etapas. `mensajeId` es la
 * pregunta o, cuando el equipo deshace lo que Hugo cambió, la respuesta: así
 * el evento de deshacer no se confunde con el del turno, que ya se procesó.
 */
export async function obtenerTurno(proyectoId: string, hiloId: string, mensajeId: string) {
  const [hilo] = await db.select().from(hilos).where(and(eq(hilos.id, hiloId), eq(hilos.proyectoId, proyectoId)));
  if (!hilo) return null;
  const buscar = (tabla: typeof mensajesFase | typeof mensajesHilo) => {
    const pregunta = db.select({ id: sql<string>`coalesce(${tabla.respondeA}, ${tabla.id})` }).from(tabla).where(eq(tabla.id, mensajeId));
    return db.select({ id: tabla.id, de: tabla.de, texto: tabla.texto, accion: tabla === mensajesFase ? sql<AccionMensajeFase | null>`${mensajesFase.datos}->'accion'` : sql<null>`null::jsonb`, fecha: tabla.createdAt, fase: tabla === mensajesFase ? etapaDeMensajeFase : sql<FaseHilo>`'ideacion'` })
      .from(tabla).innerJoin(hilos, eq(hilos.id, tabla.hiloId))
      .where(and(eq(tabla.hiloId, hiloId), or(inArray(tabla.id, pregunta), inArray(tabla.respondeA, pregunta))));
  };
  const filas = (await Promise.all([buscar(mensajesHilo), buscar(mensajesFase)])).flat();
  const pregunta = filas.find((f) => f.de === "equipo");
  const respuesta = filas.find((f) => f.de === "hugo");
  if (!pregunta || !respuesta) return null;
  // Confirmar no pasa por aquí: lo confirmado se ve en el estado del proyecto.
  const sinConfirmar = respuesta.accion?.confirmacion === null;
  return {
    fase: pregunta.fase, titulo: tituloVisible(hilo), fecha: `${formatoFechaHoraCorta(pregunta.fecha)} (hora de Colombia)`, equipo: pregunta.texto.slice(0, 8000), hugo: respuesta.texto.slice(0, 8000),
    /** Hugo dejó una tarjeta: lo que se pidió todavía no lo decide nadie. */
    ...(sinConfirmar ? { tarjetaSinConfirmar: respuesta.accion!.tipo } : {}),
    /** Se pidió por la respuesta: el turno ya se había sumado y el equipo deshizo lo que Hugo cambió con él. */
    alDeshacer: respuesta.id === mensajeId,
  };
}
