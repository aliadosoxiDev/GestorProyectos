import "server-only";
import { and, desc, eq, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, mensajesHilo, type FaseHilo } from "@/db/schema";
import { MAX_MENSAJES_RELEIDOS } from "@/features/conversaciones/conversacion";
import { tituloVisible } from "@/features/conversaciones/hilos";
import { mensajeEncontrado } from "@/features/conversaciones/hallazgo-hilo";
import { formatoFechaHoraCorta } from "@/lib/formato";
import { etapaDeMensajeFase } from "./etapa-mensaje";

type Tabla = typeof mensajesFase | typeof mensajesHilo;

/** Desde cuándo relee Hugo su hilo. Null si lo relee entero. */
async function releidoDesde(hiloId: string): Promise<Date | null> {
  const fechas = (tabla: Tabla) =>
    db.select({ en: tabla.createdAt }).from(tabla).where(eq(tabla.hiloId, hiloId)).orderBy(desc(tabla.createdAt)).limit(MAX_MENSAJES_RELEIDOS);
  const recientes = (await Promise.all([fechas(mensajesHilo), fechas(mensajesFase)])).flat().sort((a, b) => b.en.getTime() - a.en.getTime());
  return recientes[MAX_MENSAJES_RELEIDOS - 1]?.en ?? null;
}

/**
 * Solo texto de los hilos compartidos. La consulta es literal, incluso con % o
 * _. Del hilo abierto trae solo lo anterior a lo que Hugo ya relee completo.
 */
export async function buscarHilos(proyectoId: string, hiloActual: string, consulta: string) {
  const desde = await releidoDesde(hiloActual);
  const buscar = (tabla: Tabla) => {
    const posicion = sql<number>`strpos(lower(${tabla.texto}), lower(${consulta}))`;
    return db.select({
      fase: tabla === mensajesFase ? etapaDeMensajeFase : sql<FaseHilo>`'ideacion'`,
      titulo: hilos.titulo, principal: hilos.principal, hiloId: hilos.id, fecha: tabla.createdAt, de: tabla.de,
      texto: tabla.texto,
    }).from(tabla).innerJoin(hilos, eq(tabla.hiloId, hilos.id))
      .where(and(eq(hilos.proyectoId, proyectoId), or(ne(hilos.id, hiloActual), desde ? lt(tabla.createdAt, desde) : undefined), sql`${posicion} > 0`))
      .orderBy(desc(tabla.createdAt)).limit(8);
  };
  const grupos = await Promise.all([buscar(mensajesHilo), buscar(mensajesFase)]);
  return grupos.flat().sort((a, b) => b.fecha.getTime() - a.fecha.getTime()).slice(0, 8)
    .map(({ principal, titulo, texto, fecha, ...r }) => ({
      ...r,
      chat: tituloVisible({ titulo, principal }),
      fecha: `${formatoFechaHoraCorta(fecha)} (hora de Colombia)`,
      ...mensajeEncontrado(texto, consulta),
    }));
}
