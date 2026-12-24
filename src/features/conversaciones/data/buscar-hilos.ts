import "server-only";
import { and, desc, eq, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { hilos, mensajesFase, mensajesHilo, type FaseHilo } from "@/db/schema";
import { MAX_MENSAJES_RELEIDOS } from "@/features/conversaciones/conversacion";
import { tituloVisible } from "@/features/conversaciones/hilos";
import { mensajeEncontrado } from "@/features/conversaciones/hallazgo-hilo";
import { comienzoPalabra, CON_TILDE, minimoPalabras, palabrasBusqueda, SIN_TILDE, textoPlano } from "@/features/conversaciones/domain/palabras-busqueda";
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
 * Solo texto de los hilos compartidos. Primero los mensajes con la frase
 * literal (incluso con % o _) y luego los que traen más de la mitad de sus
 * palabras, en cualquier orden y sin tildes ni plurales. Del hilo abierto trae solo lo anterior a lo que Hugo ya relee completo.
 */
export async function buscarHilos(proyectoId: string, hiloActual: string, consulta: string) {
  const desde = await releidoDesde(hiloActual);
  const palabras = palabrasBusqueda(consulta);
  const buscar = (tabla: Tabla) => {
    const plano = sql`translate(lower(${tabla.texto}), ${CON_TILDE}, ${SIN_TILDE})`;
    const frase = sql`strpos(${plano}, ${textoPlano(consulta.normalize("NFC"))}) > 0`;
    const comunes = sql.join([sql`0`, ...palabras.map((p) => sql`(${plano} ~ ${`\\m${comienzoPalabra(p)}`})::int`)], sql` + `);
    // La frase completa vale más que todas las palabras sueltas.
    const puntaje = sql<number>`(case when ${frase} then ${palabras.length + 1}::int else ${comunes} end)`.mapWith(Number);
    return db.select({
      fase: tabla === mensajesFase ? etapaDeMensajeFase : sql<FaseHilo>`'ideacion'`,
      titulo: hilos.titulo, principal: hilos.principal, hiloId: hilos.id, fecha: tabla.createdAt, de: tabla.de,
      texto: tabla.texto, puntaje,
    }).from(tabla).innerJoin(hilos, eq(tabla.hiloId, hilos.id))
      .where(and(eq(hilos.proyectoId, proyectoId), or(ne(hilos.id, hiloActual), desde ? lt(tabla.createdAt, desde) : undefined), sql`${puntaje} >= ${minimoPalabras(palabras.length)}`))
      .orderBy(desc(puntaje), desc(tabla.createdAt)).limit(8);
  };
  const grupos = await Promise.all([buscar(mensajesHilo), buscar(mensajesFase)]);
  return grupos.flat().sort((a, b) => b.puntaje - a.puntaje || b.fecha.getTime() - a.fecha.getTime()).slice(0, 8)
    .map(({ principal, titulo, texto, fecha, fase, hiloId, de }) => ({
      fase, hiloId, de,
      chat: tituloVisible({ titulo, principal }),
      fecha: `${formatoFechaHoraCorta(fecha)} (hora de Colombia)`,
      ...mensajeEncontrado(texto, consulta),
    }));
}
