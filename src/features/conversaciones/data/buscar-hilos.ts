import "server-only";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, mensajesHilo } from "@/db/schema";
import { tituloVisible } from "@/features/conversaciones/hilos";

/** Solo texto de los hilos compartidos. La consulta es literal, incluso con % o _. */
export async function buscarHilos(proyectoId: string, hiloActual: string, consulta: string) {
  const buscar = (tabla: typeof mensajesFase | typeof mensajesHilo) => {
    const posicion = sql<number>`strpos(lower(${tabla.texto}), lower(${consulta}))`;
    return db.select({
      fase: hilos.fase, titulo: hilos.titulo, principal: hilos.principal, hiloId: hilos.id, fecha: tabla.createdAt, de: tabla.de,
      fragmento: sql<string>`substring(${tabla.texto} from greatest(1, ${posicion} - 250) for 800)`,
    }).from(tabla).innerJoin(hilos, eq(tabla.hiloId, hilos.id))
      .where(and(eq(hilos.proyectoId, proyectoId), ne(hilos.id, hiloActual), sql`${posicion} > 0`))
      .orderBy(desc(tabla.createdAt)).limit(8);
  };
  const grupos = await Promise.all([buscar(mensajesHilo), buscar(mensajesFase)]);
  return grupos.flat().sort((a, b) => b.fecha.getTime() - a.fecha.getTime()).slice(0, 8)
    .map(({ principal, ...r }) => ({ ...r, titulo: tituloVisible({ titulo: r.titulo, principal }) }));
}
